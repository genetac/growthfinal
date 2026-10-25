const $ = (s) => document.querySelector(s);
const query = new URLSearchParams(location.search);
let leadId = query.get('leadId') || '';
let snapshot = null;
// Unified outbox messages for the selected lead (Phase B/B2)
let unifiedOutbox = [];
// Approved facts for this lead (Phase C/C2)
let approvedFacts = [];
// Prevent automatic refreshes from overwriting an in-progress workflow edit.
let workflowDraftDirty = false;

function esc(value) { return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function dateLabel(value) { if (!value) return 'Not set'; try { return new Date(value).toLocaleString(); } catch (_) { return value; } }
function stringifyResult(result) { if (result == null) return ''; if (typeof result === 'string') return result; try { return JSON.stringify(result, null, 2); } catch (_) { return String(result); } }
function jobType(job = {}) { return String(job.type || job.jobType || job.artifactType || '').trim().toLowerCase(); }
function completed(type) {
  return (snapshot?.jobs || [])
    .filter((job) => jobType(job) === type && String(job.status || '').toLowerCase() === 'complete' && stringifyResult(job.result ?? job.output ?? job.content).trim())
    .sort((a, b) => Number(b.completedAt || b.updatedAt || 0) - Number(a.completedAt || a.updatedAt || 0))[0] || null;
}
function normalizeDateForInput(value) {
  const text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}
function workflowValuesFromForm() {
  return {
    stage: $('#stage')?.value || 'new',
    owner: $('#owner')?.value.trim() || '',
    contactEmail: $('#contactEmail')?.value.trim() || '',
    nextAction: $('#nextAction')?.value.trim() || '',
    nextActionDate: normalizeDateForInput($('#nextActionDate')?.value || ''),
    notes: $('#notes')?.value.trim() || ''
  };
}
function workflowValuesFromSnapshot(workflow = {}) {
  return {
    stage: workflow.stage || 'new',
    owner: String(workflow.owner || ''),
    contactEmail: String(workflow.contactEmail || ''),
    nextAction: String(workflow.nextAction || ''),
    nextActionDate: normalizeDateForInput(workflow.nextActionDate || ''),
    notes: String(workflow.notes || '')
  };
}
function sameWorkflowValues(a = {}, b = {}) {
  return ['stage','owner','contactEmail','nextAction','nextActionDate','notes'].every((key) => String(a[key] || '') === String(b[key] || ''));
}
function updateWorkflowDraftState() {
  if (!snapshot?.workflow) return;
  workflowDraftDirty = !sameWorkflowValues(workflowValuesFromForm(), workflowValuesFromSnapshot(snapshot.workflow));
  const notice = $('#workflowDraftNotice');
  if (notice) notice.hidden = !workflowDraftDirty;
}
function renderWorkflowFields(workflow = {}, force = false) {
  if (workflowDraftDirty && !force) return;
  const values = workflowValuesFromSnapshot(workflow);
  $('#stage').value = values.stage;
  $('#owner').value = values.owner;
  $('#contactEmail').value = values.contactEmail;
  $('#nextAction').value = values.nextAction;
  $('#nextActionDate').value = values.nextActionDate;
  $('#notes').value = values.notes;
  workflowDraftDirty = false;
  const notice = $('#workflowDraftNotice');
  if (notice) notice.hidden = true;
}
function finalReviewState(item = {}) {
  const final = item?.clientVisibilityReview?.aiFinalReview || {};
  const content = final?.content || {};
  const valid = final?.status === 'complete'
    && String(content?.headline || '').trim()
    && String(content?.executiveSummary || '').trim().length >= 40
    && Array.isArray(content?.priorityActions) && content.priorityActions.length >= 3
    && String(content?.evidenceBoundary || '').trim().length >= 20;
  return { complete: Boolean(valid), final };
}
function updateMetric(label, value) { return `<article class="metric"><span>${esc(label)}</span><b>${esc(value ?? '—')}</b></article>`; }
function slug(value) { return String(value || 'lead').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'lead'; }
function artifactLabel(job = {}) { return jobType(job) === 'pitch' ? 'Pitch deck' : 'Sales brief'; }
function artifactFilename(job = {}) { return `${slug(snapshot?.item?.name || job.businessName || 'lead')}-${jobType(job) === 'pitch' ? 'pitch-deck' : 'sales-brief'}.html`; }
function artifactHtml(job = {}) {
  const raw = stringifyResult(job.result ?? job.output ?? job.content);
  if (!raw.trim()) throw new Error('The saved deliverable has no HTML output.');
  if (/<html[\s>]/i.test(raw)) return raw;
  const title = `${snapshot?.item?.name || job.businessName || 'Lead'} — ${artifactLabel(job)}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>${esc(title)}</title><style>body{margin:0;background:#f4f7fb;color:#173d65;font:15px/1.55 Inter,system-ui,sans-serif}.artifact-wrap{max-width:1100px;margin:0 auto;padding:26px 18px}</style></head><body><main class="artifact-wrap">${raw}</main></body></html>`;
}
function briefParts(job = {}) {
  const doc = new DOMParser().parseFromString(artifactHtml(job), 'text/html');
  const cards = [...doc.querySelectorAll('.card')];
  const emailCard = cards.find((node) => /suggested outreach email/i.test(node.querySelector('h2')?.textContent || ''));
  const callCard = cards.find((node) => /discovery questions/i.test(node.querySelector('h2')?.textContent || ''));
  const text = (node) => (node?.innerText || node?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  const emailText = text(emailCard) || text(doc.body);
  const subjectMatch = emailText.match(/Subject:\s*([^\n]+)/i);
  const subject = subjectMatch?.[1]?.trim() || `A quick idea for ${snapshot?.item?.name || job.businessName || 'your business'}`;
  const body = emailText.replace(/^[\s\S]*?Subject:\s*[^\n]+\n?/i, '').replace(/Follow-up sequence[\s\S]*$/i, '').trim();
  const callText = text(callCard);
  const opener = (callText.match(/Opening message\s*\/\s*call script\s*\n([\s\S]*?)(?:\n\n|$)/i)?.[1] || callText).trim();
  return { email: `Subject: ${subject}\n\n${body || emailText}`, opener: opener || callText || 'No call opener was found in this brief.' };
}
async function copyText(value, button, label) {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(String(value || ''));
    else {
      const field = document.createElement('textarea');
      field.value = String(value || ''); field.style.position = 'fixed'; field.style.opacity = '0';
      document.body.appendChild(field); field.select(); document.execCommand('copy'); field.remove();
    }
    button.textContent = 'Copied'; setTimeout(() => { button.textContent = label; }, 1400);
  } catch (_) { button.textContent = 'Copy failed'; setTimeout(() => { button.textContent = label; }, 1600); }
}
function openArtifact(job = {}) {
  if (!leadId || !job?.id) return;
  const url = chrome.runtime.getURL(`artifact-view.html?leadId=${encodeURIComponent(leadId)}&jobId=${encodeURIComponent(job.id)}`);
  if (chrome.tabs?.create) chrome.tabs.create({ url }).catch(() => window.open(url, '_blank', 'noopener'));
  else window.open(url, '_blank', 'noopener');
}
function downloadArtifact(job = {}) {
  try {
    const blob = new Blob([artifactHtml(job)], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; anchor.download = artifactFilename(job); document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3500);
  } catch (error) { setStatus(`❌ ${error?.message || 'Could not download this deliverable.'}`, true); }
}
function openDossierForJob(job = {}) {
  if (!leadId) return;
  const focus = job?.id ? `&focusJob=${encodeURIComponent(job.id)}` : '';
  const url = chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId)}${focus}`);
  if (chrome.tabs?.create) chrome.tabs.create({ url }).catch(() => window.open(url, '_blank', 'noopener'));
  else window.open(url, '_blank', 'noopener');
}
function makeAction(label, handler, primary = false) {
  const button = document.createElement('button'); button.type = 'button'; button.textContent = label; if (primary) button.classList.add('primary'); button.addEventListener('click', handler); return button;
}
function artifactActions(job = {}) {
  const actions = document.createElement('div'); actions.className = 'artifact-actions';
  actions.append(
    makeAction('Open new tab', () => openArtifact(job)),
    makeAction('Download HTML', () => downloadArtifact(job)),
    makeAction('Open in dossier', () => openDossierForJob(job))
  );
  if (jobType(job) === 'brief') {
    actions.append(
      makeAction('Copy email', () => copyText(briefParts(job).email, actions.querySelector('[data-copy-email]'), 'Copy email')),
      makeAction('Copy call opener', () => copyText(briefParts(job).opener, actions.querySelector('[data-copy-opener]'), 'Copy call opener'))
    );
    const buttons = actions.querySelectorAll('button');
    buttons[3].dataset.copyEmail = 'true'; buttons[4].dataset.copyOpener = 'true';
  }
  return actions;
}
function renderArtifact(container, job, type) {
  container.className = 'body'; container.replaceChildren();
  if (!job) { container.classList.add('output-empty'); container.textContent = type === 'pitch' ? 'No completed Pitch Deck yet.' : 'No completed Sales Brief yet.'; return; }
  const meta = document.createElement('p'); meta.className = 'artifact-meta';
  meta.textContent = `${job.provider || 'saved'} · ${job.model || 'generated'} · completed ${dateLabel(job.completedAt || job.updatedAt)}`;
  container.append(meta, artifactActions(job));
  const iframe = document.createElement('iframe'); iframe.className = type === 'pitch' ? 'pitch-frame' : 'brief-frame'; iframe.title = `${artifactLabel(job)} for ${snapshot?.item?.name || job.businessName || 'business'}`; iframe.sandbox = 'allow-popups'; iframe.srcdoc = artifactHtml(job); container.appendChild(iframe);
}

function render({ forceWorkflow = false } = {}) {
  const item = snapshot?.item, workflow = snapshot?.workflow || {}; if (!item) return;
  $('#businessName').textContent = item.name || 'Unnamed business';
  $('#businessMeta').textContent = [item.category, item.address, item.phone].filter(Boolean).join(' · ') || 'Public scan evidence';
  const opp = item.opportunityScore || {};
  $('#summary').innerHTML = [updateMetric('Opportunity', `${opp.score ?? '—'}/100`), updateMetric('SEO', item.seoAudit?.score != null ? `${item.seoAudit.score}/100` : '—'), updateMetric('Mobile', item.pageSpeed?.mobileScore != null ? `${item.pageSpeed.mobileScore}/100` : '—'), updateMetric('Priority', (opp.humanPriority || 'Auto').replace(/^./, (c) => c.toUpperCase()))].join('');
  $('#nextActionTitle').textContent = workflow.nextAction || 'No next action set';
  $('#nextActionMeta').textContent = [workflow.nextActionDate ? `Follow up ${workflow.nextActionDate}` : '', workflow.owner ? `Owner: ${workflow.owner}` : ''].filter(Boolean).join(' · ') || 'Log the outcome after the next contact.';
  $('#whyNow').innerHTML = (opp.reasons || []).slice(0, 4).map((x) => `<span>${esc(x)}</span>`).join('') || '<span>Run a scan to calculate evidence priority.</span>';
  renderWorkflowFields(workflow, forceWorkflow);
  renderArtifact($('#briefOutput'), completed('brief'), 'brief');
  renderArtifact($('#pitchOutput'), completed('pitch'), 'pitch');
  const schema = completed('schema'); $('#schemaOutput').className = 'body' + (schema ? '' : ' output-empty'); $('#schemaOutput').innerHTML = schema ? `<pre class="schema">${esc(stringifyResult(schema.result ?? schema.output ?? schema.content))}</pre>` : 'No completed Schema draft yet.';
  const activities = [...(workflow.activities || [])].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  const jobs = [...(snapshot.jobs || [])].sort((a, b) => Number(b.updatedAt || b.completedAt || 0) - Number(a.updatedAt || a.completedAt || 0));
  $('#activityOutput').className = 'body' + ((activities.length || jobs.length) ? '' : ' output-empty');
  $('#activityOutput').innerHTML = [...activities.map((x) => `<article class="activity"><b>${esc(x.type || 'Activity')}</b> · ${esc(x.text || x.outcome || 'Update')}<small>${esc(dateLabel(x.createdAt))}</small></article>`), ...jobs.slice(0, 8).map((x) => `<article class="activity"><b>AI · ${esc(jobType(x) || 'job')}</b> · ${esc(x.status || 'queued')}<small>${esc(dateLabel(x.updatedAt || x.completedAt || x.createdAt))}</small></article>`)].join('') || 'No activity recorded yet.';

  // Render unified outbox messages in the Email & Threads card
  renderEmailThreads();

  // Render approved facts memory
  renderMemory();
}

// Render approved facts memory
function renderMemory() {
  const container = document.getElementById('memoryOutput');
  const form = document.getElementById('factApprovalForm');
  const approveButton = document.getElementById('approveFactBtn');
  const gate = document.getElementById('memoryGateStatus');
  const { complete, final } = finalReviewState(snapshot?.item || {});
  if (form) form.setAttribute('aria-disabled', complete ? 'false' : 'true');
  if (approveButton) approveButton.disabled = !complete || !String(document.getElementById('factStatement')?.value || '').trim();
  if (gate) {
    gate.className = `memory-gate-status ${complete ? 'is-ready' : 'is-blocked'}`;
    gate.textContent = complete
      ? '✓ This lead’s Final AI Client Review is complete. You may explicitly approve evidence-linked facts for future retrieval.'
      : final?.status === 'queued' || final?.status === 'running'
        ? 'Final AI Client Review is generating. Facts stay unavailable until this lead’s review passes validation.'
        : 'Complete this lead’s Final AI Client Review first. Call notes and workflow entries remain operational records and are never added to memory automatically.';
  }
  if (!container) return;
  if (!approvedFacts || approvedFacts.length === 0) {
    container.className = 'body output-empty';
    container.textContent = 'No approved facts yet.';
    return;
  }
  container.className = 'body';
  container.replaceChildren();
  approvedFacts
    .sort((a, b) => Number(b.approvedAt || b.createdAt || 0) - Number(a.approvedAt || a.createdAt || 0))
    .forEach((fact) => {
      const when = dateLabel(fact.approvedAt || fact.createdAt);
      const row = document.createElement('article');
      row.className = 'activity';
      row.innerHTML = `<b>Fact</b> · ${esc(fact.statement || '')}<small>approved ${esc(when)}</small>`;
      const revoke = document.createElement('button');
      revoke.type = 'button';
      revoke.className = 'secondary-action';
      revoke.textContent = 'Revoke';
      revoke.addEventListener('click', () => revokeApprovedFact(fact.id));
      row.appendChild(revoke);
      container.appendChild(row);
    });
}

// Render email threads / queued outbox messages
function renderEmailThreads() {
  const container = document.getElementById('emailThreadOutput');
  if (!container) return;
  if (!unifiedOutbox || unifiedOutbox.length === 0) {
    container.className = 'body output-empty';
    container.textContent = 'No queued emails yet.';
    return;
  }
  container.className = 'body';
  container.innerHTML = unifiedOutbox
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0))
    .map((msg) => {
      const when = dateLabel(msg.updatedAt || msg.createdAt);
      const status = esc(msg.status || 'queued');
      const subject = esc(msg.subject || '(No subject)');
      return `<article class="activity"><b>Email</b> · ${subject}<small>${status} · ${when}</small></article>`;
    })
    .join('');
}
async function approveFactForMemory() {
  const statementField = document.getElementById('factStatement');
  const sourceField = document.getElementById('factEvidenceSource');
  const status = document.getElementById('factApprovalStatus');
  const statement = String(statementField?.value || '').replace(/\s+/g, ' ').trim();
  const { complete, final } = finalReviewState(snapshot?.item || {});
  if (!complete) {
    if (status) { status.textContent = '❌ Complete this lead’s Final AI Client Review before adding memory.'; status.classList.add('error'); }
    return;
  }
  if (statement.length < 8) {
    if (status) { status.textContent = '❌ Add a specific verified statement of at least 8 characters.'; status.classList.add('error'); }
    return;
  }
  try {
    const memory = await import(chrome.runtime.getURL('memory.js'));
    const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
    const source = String(sourceField?.value || 'client-review');
    const evidenceRef = source === 'client-review'
      ? `client-review:${final?.id || final?.jobId || snapshot?.item?.clientVisibilityReview?.id || 'current'}`
      : `captured-scan:${snapshot?.item?.scanMeta?.capturedAt || snapshot?.item?.id || 'current'}`;
    const fact = await memory.addApprovedFact({
      leadId,
      evidenceIds: [evidenceRef],
      statement,
      approvedBy: 'local-user'
    });
    await eventBus.addEvent('fact_approved', {
      leadId,
      payload: { factId: fact.id, text: statement, evidenceRef }
    });
    if (statementField) statementField.value = '';
    if (status) { status.textContent = '✓ Fact approved and linked to retained evidence.'; status.classList.remove('error'); }
    await load({ forceWorkflow: false });
  } catch (error) {
    if (status) { status.textContent = `❌ ${error?.message || error}`; status.classList.add('error'); }
  }
}
async function revokeApprovedFact(factId) {
  try {
    const memory = await import(chrome.runtime.getURL('memory.js'));
    const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
    await memory.revokeFact(factId);
    await eventBus.addEvent('fact_revoked', { leadId, payload: { factId } });
    await load({ forceWorkflow: false });
  } catch (error) {
    const status = document.getElementById('factApprovalStatus');
    if (status) { status.textContent = `❌ ${error?.message || error}`; status.classList.add('error'); }
  }
}
async function load({ forceWorkflow = false } = {}) {
  try {
    if (!leadId) { const saved = await chrome.storage.local.get('leadDeskSelectedLeadV65'); leadId = String(saved.leadDeskSelectedLeadV65 || ''); }
    if (!leadId) throw new Error('No lead selected. Open Focus Window from Lead Desk.');
    const response = await chrome.runtime.sendMessage({ type: 'get-lead-workspace', leadId });
    if (!response?.ok) throw new Error(response?.error || 'Lead could not be loaded.');
    snapshot = response;

    // Fetch unified events and outbox messages for this lead. Dynamic import avoids
    // bundling overhead if the event-bus module is unused. This call may fail
    // gracefully if the module is not present (e.g. older extension versions).
    try {
      const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
      const events = await eventBus.getEventsForLead(leadId);
      const outbox = await eventBus.getOutboxForLead(leadId);
      // Merge events and outbox into activities for display. We prepend these
      // unified events so that they appear before legacy activities.
      if (!snapshot.workflow) snapshot.workflow = {};
      const extraActivities = [];
      for (const evt of events) {
        extraActivities.push({ type: evt.eventType || 'event', text: evt.payload?.text || evt.payload?.description || evt.eventType, createdAt: evt.createdAt });
      }
      for (const msg of outbox) {
        extraActivities.push({ type: `outbox:${msg.channel}`, text: msg.subject || msg.templateId || 'Outbound message', createdAt: msg.updatedAt || msg.createdAt });
      }
      snapshot.workflow.activities = [...extraActivities, ...(snapshot.workflow.activities || [])];

      // Store unified outbox globally for rendering
      unifiedOutbox = outbox;

      // Fetch approved facts for this lead from memory
      try {
        const memory = await import(chrome.runtime.getURL('memory.js'));
        approvedFacts = await memory.getApprovedFactsForLead(leadId);
      } catch (err) {
        console.warn('Memory retrieval failed', err);
        approvedFacts = [];
      }
    } catch (err) {
      console.warn('Unified event retrieval failed', err);
    }
    // Render after all local stores have been retrieved. This lets Memory and
    // Email & Threads reflect the same refresh without resetting an active
    // workflow draft.
    render({ forceWorkflow });
  } catch (error) { $('#businessName').textContent = 'Lead unavailable'; $('#businessMeta').textContent = error?.message || 'Open a lead from the extension sidebar.'; }
}
function setStatus(text, error = false) { const target = $('#workspaceStatus'); target.textContent = text; target.classList.toggle('error', error); }
async function saveWorkflow(logCall = false) {
  if (!snapshot?.item) return;
  const dateField = $('#nextActionDate');
  if (dateField && !dateField.validity.valid) {
    setStatus('❌ Enter the follow-up date as YYYY-MM-DD or use the calendar picker.', true);
    dateField.focus();
    return;
  }
  const patch = workflowValuesFromForm();
  try {
    if (logCall) {
      const outcome = $('#outcome').value;
      const response = await chrome.runtime.sendMessage({ type: 'add-lead-activity', leadId, activity: { type: 'call', outcome, text: patch.notes || outcome || 'Call logged', createdAt: Date.now() }, workflowPatch: patch });
      if (!response?.ok) throw new Error(response?.error || 'Could not log call.');
      setStatus('✓ Call logged and follow-up saved.');
      // Record a unified audit event for the call. §C.1.3 (B0): pass
      // payload.action: 'call_logged' so the audit ledger captures the
      // specific operator action even though the legacy alias now maps
      // to audit.recorded. Wrapped in try/catch so a logging failure
      // never breaks the call-log flow.
      try {
        const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
        await eventBus.addEvent('call_logged', { leadId, payload: { action: 'call_logged', outcome, notes: patch.notes } });
      } catch (err) { console.warn('addEvent failed', err); }
    } else {
      const response = await chrome.runtime.sendMessage({ type: 'update-lead-workflow', leadId, patch });
      if (!response?.ok) throw new Error(response?.error || 'Could not save lead update.');
      setStatus('✓ Lead update saved.');
      // Record a unified audit event for the workflow update. §C.1.3 (B0):
      // pass payload.action: 'workflow_updated' so the audit ledger
      // captures the specific operator action.
      try {
        const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
        await eventBus.addEvent('workflow_updated', { leadId, payload: { action: 'workflow_updated', ...patch } });
      } catch (err) { console.warn('addEvent failed', err); }
    }
    workflowDraftDirty = false;
    await load({ forceWorkflow: true });
  } catch (error) { setStatus(`❌ ${error?.message || error}`, true); }
}
$('#refreshBtn').addEventListener('click', load);
$('#closeBtn').textContent = 'OS';
$('#closeBtn').title = 'Open shared research workspace';
$('#closeBtn').addEventListener('click', async () => {
  const stored = await chrome.storage.local.get('growthOsLocalUrlV9640');
  const target = new URL(stored.growthOsLocalUrlV9640 || 'http://127.0.0.1:4174/app');
  target.pathname = '/research';
  await chrome.tabs.create({ url: target.href, active: true });
});
$('#saveWorkflowBtn').addEventListener('click', () => saveWorkflow(false));
$('#logCallBtn').addEventListener('click', () => saveWorkflow(true));
$('#openDossierBtn').addEventListener('click', () => openDossierForJob());
['stage','owner','contactEmail','nextAction','nextActionDate','notes'].forEach((id) => {
  document.getElementById(id)?.addEventListener('input', updateWorkflowDraftState);
  document.getElementById(id)?.addEventListener('change', updateWorkflowDraftState);
});
document.getElementById('factStatement')?.addEventListener('input', renderMemory);
document.getElementById('approveFactBtn')?.addEventListener('click', approveFactForMemory);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.leadDeskSelectedLeadV65 || changes.mapsSeoScannerState || changes.mapsSeoScannerAiJobs || changes.scanState || changes.aiJobs || changes.mapsSeoUnifiedEvents || changes.mapsSeoOutboxMessages || changes.mapsSeoApprovedFacts) {
    load({ forceWorkflow: false });
  }
});
// B0 §C.2.4: pause the 8-second auto-refresh when the tab is hidden.
// See dossier.js for the same fix — same rationale.
setInterval(() => {
  if (document.visibilityState === 'visible') load({ forceWorkflow: false });
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') load({ forceWorkflow: false });
});
load({ forceWorkflow: true });

// Phase B/B2 — Email compose controls
document.getElementById('newEmailBtn')?.addEventListener('click', () => {
  const form = document.getElementById('emailComposeForm');
  if (form) form.style.display = 'block';
  document.getElementById('newEmailBtn').style.display = 'none';
});
document.getElementById('cancelEmailBtn')?.addEventListener('click', () => {
  const form = document.getElementById('emailComposeForm');
  if (form) form.style.display = 'none';
  document.getElementById('newEmailBtn').style.display = 'inline-block';
});
document.getElementById('sendEmailBtn')?.addEventListener('click', async () => {
  const subject = document.getElementById('composeSubject').value.trim();
  const body = document.getElementById('composeBody').value.trim();
  if (!leadId) return;
  try {
    const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
    const message = await eventBus.addOutboxMessage({ leadId, channel:'email', recipient: document.getElementById('contactEmail').value.trim(), subject, body, status:'queued' });
    await eventBus.addEvent('message_queued', { leadId, payload: { messageId: message.id, channel:'email', subject } });
    // Reset compose form
    document.getElementById('composeSubject').value = '';
    document.getElementById('composeBody').value = '';
    document.getElementById('emailComposeForm').style.display = 'none';
    document.getElementById('newEmailBtn').style.display = 'inline-block';
    setStatus('✓ Email queued');
    await load({ forceWorkflow: false });
  } catch (err) {
    setStatus(`❌ ${err?.message || err}`, true);
  }
});


// ═══════════════════════════════════════════════════════════════
// v9.5.6.1 — Google Places verification in Lead Desk
// The returned rating/review count remains a live in-memory result. Only the
// strict Place ID reference is retained in the scan record.
// ═══════════════════════════════════════════════════════════════
(function installGooglePlacesLeadDeskV9561() {
  function ratingLine(live = {}) {
    const rating = Number(live?.rating);
    const count = Number(live?.count);
    return `${Number.isFinite(rating) ? rating : '—'} ★ · ${Number.isFinite(count) ? count : '—'} Google reviews`;
  }
  function renderGooglePlacesVerificationV9561() {
    const host = document.getElementById('googlePlacesVerificationOutputV9561');
    if (!host) return;
    const item = snapshot?.item || {};
    const live = item?.placesRating;
    const hasIdentity = Boolean(item?.placesVerificationIdentity?.placeId);
    host.className = 'body';
    host.replaceChildren();
    const note = document.createElement('p');
    note.className = 'field-help';
    const title = document.createElement('p');
    if (live?.status === 'verified') {
      title.innerHTML = `<b>Final Google Maps reading · API verified:</b> ${esc(ratingLine(live))}`;
      note.textContent = `Current final Maps reading verified at ${dateLabel(live.verifiedAt)}. This is not a ranking, sentiment, traffic, or conversion measurement. Refresh it before sharing a client-facing claim.`;
      if (live.googleMapsUri) {
        const link = document.createElement('a');
        link.href = live.googleMapsUri; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = 'Open verified Google Maps place ↗';
        host.append(title, link, note);
      } else host.append(title, note);
    } else {
      title.innerHTML = hasIdentity
        ? '<b>Previous strict Place ID match retained.</b> The rating itself is not reused; run a fresh live verification.'
        : '<b>Not API verified.</b> The scanner’s Maps-page rating is an observation, not a final API-verified Maps reading.';
      note.textContent = 'Manual only. This checks the selected company’s captured name and address against Google Places, blocks uncertain matches, then requests the current rating and review count.';
      host.append(title, note);
    }
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'secondary-action';
    button.textContent = live?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API';
    button.disabled = !item?.name || !item?.address;
    button.title = button.disabled ? 'A captured public name and street address are required before this business can be verified.' : 'Verify the selected business with a strict Google Places name-and-address match.';
    button.addEventListener('click', async () => {
      const original = button.textContent;
      button.disabled = true; button.textContent = 'Verifying…';
      try {
        const response = await chrome.runtime.sendMessage({ type:'google-places-verify-lead-v9559', leadId });
        if (!response?.ok) throw new Error(response?.error || 'Could not verify this Google Places rating.');
        setStatus(`✓ Final Google Maps reading verified ${ratingLine(response.live)}.`, false);
        await load({ forceWorkflow:false });
      } catch (error) {
        setStatus(`❌ Google Places rating was not verified: ${error?.message || error}`, true);
        button.disabled = false; button.textContent = original;
      }
    });
    host.appendChild(button);
  }
  const renderV9561Base = render;
  render = function renderLeadDeskWithGooglePlacesV9561(options = {}) {
    renderV9561Base(options);
    renderGooglePlacesVerificationV9561();
  };
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.8.1 — Detachable Lead Desk: visible, recalculable priority
// The sidebar and standalone Lead Desk read the same saved lead evidence.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const escV9581 = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const percentV9581 = (value) => Number.isFinite(Number(value)) ? `${Math.round(Number(value))}%` : '—';
  function renderLeadPriorityV9581() {
    const host = document.getElementById('leadPriorityOutputV9581');
    if (!host) return;
    const item = snapshot?.item || {};
    const score = item?.opportunityScore || {};
    const workflow = snapshot?.workflow || item?.workflow || {};
    const breakdown = Array.isArray(score?.breakdown) ? score.breakdown : [];
    const human = String(score?.humanPriority || workflow?.humanPriority || 'auto');
    const adjustment = Number(score?.manualAdjustment ?? workflow?.manualAdjustment ?? 0);
    const rows = breakdown.length
      ? breakdown.map((entry) => `<article class="priority-row-v9581"><span>${escV9581(entry.label || 'Evidence signal')}</span><b>${percentV9581(entry.weight)}</b><small>${escV9581(entry.detail || 'No retained detail.')}</small></article>`).join('')
      : '<p class="field-help">No lead-priority breakdown is retained yet. Recalculate this lead after the scan has completed.</p>';
    const recalculation = score?.recalculation || workflow?.priorityRecalculation || null;
    const recalculationStatus = recalculation?.at
      ? `Last recalculation: ${new Date(Number(recalculation.at)).toLocaleString()} · ${Number(recalculation.changed || 0)} changed · ${Number(recalculation.unchanged || 0)} unchanged. Internal scan evidence only; no external research request was made.`
      : 'Uses the saved internal evidence model only. It does not create external keyword, backlink, SERP, or ranking data.';
    host.className = 'body';
    host.innerHTML = `<p class="field-help"><b>System opportunity:</b> ${escV9581(score.systemScore ?? score.score ?? '—')}/100 · <b>Manual adjustment:</b> ${adjustment > 0 ? '+' : ''}${escV9581(adjustment)} · <b>Working priority:</b> ${escV9581(score.score ?? '—')} · ${escV9581(human)}</p><div class="priority-grid-v9581">${rows}</div><div class="actions"><button id="recalculateLeadPriorityV9581" type="button" class="primary">Recalculate this lead</button><button id="openLeadPriorityDossierV9581" type="button">Open priority in Dossier</button></div><p id="leadPriorityStatusV9581" class="status">${escV9581(recalculationStatus)}</p>`;
    document.getElementById('recalculateLeadPriorityV9581')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const status = document.getElementById('leadPriorityStatusV9581');
      const original = button.textContent;
      button.disabled = true; button.textContent = 'Recalculating…';
      try {
        const response = await chrome.runtime.sendMessage({ type:'rescore-current-lead-v9581', leadId });
        if (!response?.ok) throw new Error(response?.error || 'Could not recalculate this lead.');
        if (status) status.textContent = `✓ ${response?.message || 'Recalculated from the current saved scan evidence.'}`;
        await load({ forceWorkflow:false });
        const persistedStatus = document.getElementById('leadPriorityStatusV9581');
        if (persistedStatus) { persistedStatus.classList.remove('error'); persistedStatus.textContent = `✓ ${response?.message || 'Recalculated from the current saved scan evidence.'}`; }
      } catch (error) {
        if (status) { status.textContent = `❌ ${error?.message || error}`; status.classList.add('error'); }
      } finally { button.disabled = false; button.textContent = original; }
    });
    document.getElementById('openLeadPriorityDossierV9581')?.addEventListener('click', () => openDossierForJob());
  }
  const renderLeadDeskV9581Base = render;
  render = function renderLeadDeskPriorityV9581(options = {}) {
    renderLeadDeskV9581Base(options);
    renderLeadPriorityV9581();
  };
})();


// v9.5.8.4 — release-safety heartbeat for the detachable Lead Desk.
chrome.runtime.sendMessage({ type:'record-release-safety-heartbeat-v9584', surface:'lead-desk', href:location.pathname }).catch(() => {});

// ═══════════════════════════════════════════════════════════════
// v0.47 — Mobile Prospecting & Outreach
// One phone-first surface: source-linked contacts → prepared copy → user-
// initiated phone/email/message app. Opening an intent never claims delivery.
// ═══════════════════════════════════════════════════════════════
;(() => {
  let outreachModuleV47 = null;
  let outreachStateV47 = null;
  let emailAutomationV47 = null;

  const moduleV47 = async () => outreachModuleV47 || (outreachModuleV47 = await import(chrome.runtime.getURL('mobile-outreach.js')));
  const statusV47 = (text, error = false) => {
    const node = document.getElementById('mobileOutreachStatusV47');
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('error', Boolean(error));
  };
  const safeTextV47 = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const openIntentHrefV47 = (href) => {
    if (!href) return false;
    const anchor = document.createElement('a');
    anchor.href = href;
    if (/^https?:/i.test(href)) { anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => anchor.remove(), 1000);
    return true;
  };
  const briefCopyV47 = () => {
    const brief = completed('brief');
    if (!brief) return null;
    try {
      const parts = briefParts(brief);
      const email = String(parts.email || '').trim();
      const subject = email.match(/^Subject:\s*([^\n]+)/i)?.[1]?.trim() || '';
      const body = email.replace(/^Subject:\s*[^\n]+\n*/i, '').trim();
      return { brief, subject, body, opener: String(parts.opener || '').trim() };
    } catch (_) { return null; }
  };
  const currentCopyV47 = () => ({
    subject: document.getElementById('mobileEmailSubjectV47')?.value.trim() || outreachStateV47?.draft?.subject || '',
    emailBody: document.getElementById('mobileEmailBodyV47')?.value.trim() || outreachStateV47?.draft?.emailBody || '',
    messageBody: document.getElementById('mobileMessageBodyV47')?.value.trim() || outreachStateV47?.draft?.messageBody || '',
    callOpener: document.getElementById('mobileCallOpenerV47')?.value.trim() || outreachStateV47?.draft?.callOpener || ''
  });
  const selectedEmailV47 = async () => {
    const mod = await moduleV47();
    const typed = mod.normalizeEmail(document.getElementById('contactEmail')?.value || '');
    return typed || outreachStateV47?.contacts?.preferredEmail?.value || '';
  };
  const selectedPhoneV47 = () => outreachStateV47?.contacts?.preferredPhone?.value || '';

  async function recordIntentV47(channel, recipient, contact = null) {
    const payload = {
      type: 'record-mobile-outreach-intent-v47', leadId, channel,
      recipient: String(recipient || '').slice(0, 320),
      sourceUrl: String(contact?.sourceUrl || '').slice(0, 1500),
      sourceLabel: String(contact?.label || '').slice(0, 180)
    };
    chrome.runtime.sendMessage(payload).catch(() => {});
    try {
      const eventBus = await import(chrome.runtime.getURL('event-bus.js'));
      eventBus.addEvent('audit_logged', {
        leadId,
        payload: { action:'outreach_intent_opened', channel, recipient:String(recipient || ''), sourceUrl:contact?.sourceUrl || '' },
        idempotencyKey: `outreach-intent:${leadId}:${channel}:${Date.now()}`
      }).catch(() => {});
    } catch (_) {}
  }

  function sourceRowV47(contact = {}) {
    const article = document.createElement('article');
    article.className = 'mobile-contact-source';
    const label = document.createElement('div');
    label.innerHTML = `<b>${esc(contact.kind === 'email' ? contact.value : contact.value)}</b><small>${esc(contact.label || 'Public business contact')} · ${esc(contact.scope || 'public')}</small>`;
    article.appendChild(label);
    if (contact.sourceUrl) {
      const link = document.createElement('a');
      link.href = contact.sourceUrl; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = 'Source ↗';
      article.appendChild(link);
    }
    return article;
  }

  async function renderMobileOutreachV47() {
    const item = snapshot?.item || {};
    if (!item?.name) return;
    const mod = await moduleV47();
    const contacts = mod.collectPublicContacts(item, snapshot?.workflow || item?.workflow || {});
    const deterministic = mod.buildDeterministicOutreach(item);
    const brief = briefCopyV47();
    const draft = {
      ...deterministic,
      subject: brief?.subject || deterministic.subject,
      emailBody: brief?.body || deterministic.emailBody,
      callOpener: brief?.opener || deterministic.callOpener
    };
    outreachStateV47 = { item, contacts, draft, brief };

    // Put the best public business email into the existing workflow field for
    // operator review, but do not persist it until the user saves/uses it.
    const workflowEmail = String(snapshot?.workflow?.contactEmail || '').trim();
    const contactEmail = document.getElementById('contactEmail');
    if (contactEmail && !workflowEmail && !workflowDraftDirty && !contactEmail.value.trim() && contacts.preferredEmail?.value) {
      contactEmail.value = contacts.preferredEmail.value;
      updateWorkflowDraftState();
    }

    const summary = document.getElementById('mobileContactSummaryV47');
    if (summary) {
      summary.replaceChildren();
      const phone = document.createElement('div'); phone.className = 'mobile-contact-pill';
      phone.innerHTML = `<span>Phone</span><b>${esc(contacts.preferredPhone?.value || 'Not captured')}</b><small>${esc(contacts.preferredPhone?.label || 'No source-linked public phone')}</small>`;
      const email = document.createElement('div'); email.className = 'mobile-contact-pill';
      email.innerHTML = `<span>Email</span><b>${esc(contacts.preferredEmail?.value || 'Not captured')}</b><small>${esc(contacts.preferredEmail?.label || 'No source-linked public email')}</small>`;
      summary.append(phone, email);
    }

    const fields = {
      mobileEmailSubjectV47: draft.subject,
      mobileEmailBodyV47: draft.emailBody,
      mobileMessageBodyV47: draft.messageBody,
      mobileCallOpenerV47: draft.callOpener
    };
    for (const [id, value] of Object.entries(fields)) {
      const node = document.getElementById(id);
      if (node && !node.matches(':focus')) node.value = value || '';
    }

    const sources = document.getElementById('mobileContactSourcesV47');
    if (sources) {
      sources.replaceChildren();
      const title = document.createElement('p'); title.className = 'field-help';
      title.textContent = contacts.contacts.length
        ? 'Public contact provenance — prefer general business channels; published manager/owner-role contacts remain explicitly labelled.'
        : 'No source-linked public business contact was captured. Re-scan/enrich the company before outreach.';
      sources.appendChild(title);
      contacts.contacts.slice(0, 8).forEach((contact) => sources.appendChild(sourceRowV47(contact)));
    }

    const phone = contacts.preferredPhone?.value || '';
    const email = await selectedEmailV47();
    const suppressed = Boolean(snapshot?.workflow?.doNotContact);
    const call = document.getElementById('callProspectBtnV47');
    const sms = document.getElementById('smsProspectBtnV47');
    const wa = document.getElementById('whatsappProspectBtnV47');
    const emailButton = document.getElementById('emailProspectBtnV47');
    if (call) { call.disabled = suppressed || !phone; call.title = suppressed ? 'This prospect is on the local do-not-contact list.' : (phone ? `Call ${phone}` : 'No source-linked public phone was captured.'); }
    if (sms) { sms.disabled = suppressed || !phone; sms.title = suppressed ? 'This prospect is on the local do-not-contact list.' : (phone ? `Open SMS to ${phone}` : 'No source-linked public phone was captured.'); }
    if (wa) { const href = mod.buildWhatsAppHref(phone, draft.messageBody); wa.disabled = suppressed || !href; wa.title = suppressed ? 'This prospect is on the local do-not-contact list.' : (href ? `Open WhatsApp to ${phone}` : 'WhatsApp requires a clearly international public phone number.'); }
    if (emailButton) { emailButton.disabled = suppressed || !email; emailButton.title = suppressed ? 'This prospect is on the local do-not-contact list.' : (email ? `Open email composer for ${email}` : 'No source-linked public business email was captured.'); }

    try {
      const response = await chrome.runtime.sendMessage({ type:'get-email-automation-v70' });
      emailAutomationV47 = response?.ok ? response.settings : null;
    } catch (_) { emailAutomationV47 = null; }
    const dispatch = document.getElementById('dispatchEmailBtnV47');
    const connected = Boolean(!suppressed && emailAutomationV47?.enabled && emailAutomationV47?.endpoint && emailAutomationV47?.app !== 'none' && brief?.brief?.id && email);
    if (dispatch) {
      dispatch.hidden = !connected;
      dispatch.disabled = !connected;
      dispatch.textContent = emailAutomationV47?.deliveryMode === 'send' ? 'Send via connected email app' : 'Create connected email draft';
    }
    const suppress = document.getElementById('suppressProspectBtnV47');
    if (suppress) {
      suppress.disabled = suppressed;
      suppress.textContent = suppressed ? 'Do not contact ✓' : 'Do not contact';
      suppress.title = suppressed ? 'This lead is excluded from the mobile prospect queue.' : 'Exclude this business from future prospect queue outreach.';
    }
    if (suppressed) statusV47('This business is on the local do-not-contact list. Outreach actions are disabled.');

    try {
      const queue = await chrome.runtime.sendMessage({ type:'get-mobile-prospect-queue-v47', leadId });
      const next = document.getElementById('nextProspectBtnV47');
      if (next) {
        next.disabled = !queue?.ok || !queue?.nextLeadId || queue.nextLeadId === leadId;
        next.dataset.nextLeadId = queue?.nextLeadId || '';
        next.textContent = queue?.remaining != null ? `Next lead → ${queue.remaining} left` : 'Next lead →';
      }
    } catch (_) {}
  }

  async function launchChannelV47(channel) {
    const mod = await moduleV47();
    const copy = currentCopyV47();
    const phone = selectedPhoneV47();
    const phoneContact = outreachStateV47?.contacts?.preferredPhone || null;
    const email = await selectedEmailV47();
    const emailContact = outreachStateV47?.contacts?.emails?.find((entry) => entry.value === email) || outreachStateV47?.contacts?.preferredEmail || null;
    let href = '';
    let recipient = '';
    if (channel === 'call') { recipient = phone; href = mod.buildTelHref(phone); }
    if (channel === 'sms') { recipient = phone; href = mod.buildSmsHref(phone, copy.messageBody); }
    if (channel === 'whatsapp') { recipient = phone; href = mod.buildWhatsAppHref(phone, copy.messageBody); }
    if (channel === 'email') { recipient = email; href = mod.buildMailtoHref(email, copy.subject, copy.emailBody); }
    if (!href) { statusV47(`❌ No usable public ${channel === 'email' ? 'email' : 'phone'} is available for this action.`, true); return; }
    recordIntentV47(channel, recipient, channel === 'email' ? emailContact : phoneContact);
    openIntentHrefV47(href);
    statusV47(channel === 'call'
      ? '☎ Phone app opened. Log the call outcome when you return.'
      : channel === 'email'
        ? '✉ Email composer opened. Growth OS has not marked the message as sent.'
        : `${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} composer opened. Growth OS has not marked the message as sent.`);
  }

  document.getElementById('callProspectBtnV47')?.addEventListener('click', () => launchChannelV47('call'));
  document.getElementById('smsProspectBtnV47')?.addEventListener('click', () => launchChannelV47('sms'));
  document.getElementById('whatsappProspectBtnV47')?.addEventListener('click', () => launchChannelV47('whatsapp'));
  document.getElementById('emailProspectBtnV47')?.addEventListener('click', () => launchChannelV47('email'));
  document.getElementById('dispatchEmailBtnV47')?.addEventListener('click', async () => {
    const copy = currentCopyV47();
    const email = await selectedEmailV47();
    const briefId = outreachStateV47?.brief?.brief?.id || '';
    if (!email || !briefId) { statusV47('❌ A public business email and completed Sales Brief are required.', true); return; }
    const mode = emailAutomationV47?.deliveryMode === 'send' ? 'send this approved outreach through the connected email app' : 'create this draft in the connected email app';
    if (!confirm(`Confirm that you want Growth OS to ${mode} for ${email}?`)) return;
    const button = document.getElementById('dispatchEmailBtnV47');
    const original = button.textContent; button.disabled = true; button.textContent = 'Working…';
    try {
      const response = await chrome.runtime.sendMessage({
        type:'dispatch-email-v70', leadId, briefJobId:briefId, recipient:email,
        subject:copy.subject, bodyText:copy.emailBody, confirmed:true, auto:false
      });
      if (!response?.ok) throw new Error(response?.error || 'The connected email app rejected the request.');
      statusV47(response.intent === 'create_draft' ? '✓ Email draft requested in the connected app.' : '✓ Email handed to the connected sending app.');
      await load({ forceWorkflow:false });
    } catch (error) { statusV47(`❌ ${error?.message || error}`, true); }
    finally { button.disabled = false; button.textContent = original; }
  });
  document.getElementById('suppressProspectBtnV47')?.addEventListener('click', async () => {
    if (!window.confirm('Mark this business as Do not contact? It will be removed from the phone prospect queue and outreach actions will be disabled.')) return;
    statusV47('Saving do-not-contact preference…');
    try {
      const response = await chrome.runtime.sendMessage({ type:'set-mobile-prospect-suppression-v47', leadId, suppressed:true, reason:'operator-do-not-contact' });
      if (!response?.ok) throw new Error(response?.error || 'Could not save do-not-contact preference.');
      await load({ forceWorkflow:false });
      statusV47('Do not contact saved. This business is excluded from the prospect queue.');
    } catch (error) { statusV47(error?.message || 'Could not save do-not-contact preference.', true); }
  });

  document.getElementById('nextProspectBtnV47')?.addEventListener('click', async (event) => {
    const nextLeadId = String(event.currentTarget?.dataset?.nextLeadId || '').trim();
    if (!nextLeadId) return;
    leadId = nextLeadId;
    await chrome.storage.local.set({ leadDeskSelectedLeadV65: leadId });
    const url = new URL(location.href); url.searchParams.set('leadId', leadId); history.replaceState(null, '', url.toString());
    workflowDraftDirty = false;
    statusV47('Loading next prospect…');
    await load({ forceWorkflow:true });
  });

  const renderMobileOutreachBaseV47 = render;
  render = function renderLeadDeskMobileOutreachV47(options = {}) {
    renderMobileOutreachBaseV47(options);
    renderMobileOutreachV47().catch((error) => statusV47(`❌ ${error?.message || error}`, true));
  };
})();
