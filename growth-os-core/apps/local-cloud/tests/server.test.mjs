import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const port = 43871;
const token = 'test-device-token-123';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-os-cloud-'));
const child = spawn(process.execPath, ['apps/local-cloud/server.mjs'], {
  cwd: path.resolve(import.meta.dirname, '../../..'),
  env: { ...process.env, PORT: String(port), HOST: '0.0.0.0', GROWTH_OS_TOKEN: token, GROWTH_OS_DATA_DIR: dataDir, GROWTH_OS_ADMIN_PASSWORD: 'Admin123!', GROWTH_OS_USER_PASSWORD: 'User123!' },
  stdio: ['ignore', 'pipe', 'pipe']
});
async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    try { const res = await fetch(`http://127.0.0.1:${port}/api/health`); if (res.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('Local cloud did not start.');
}
async function login(email, password) {
  const response = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  assert.equal(response.status, 200); return response.json();
}
function snapshot(workspaceId) {
  return { version: '0.6.0', workspaceId, leads: [], intakes: [], projects: [], proposals: [], activities: [], settings: { workspaceName: 'Test', currency: 'EUR', language: 'en', defaultPrice: 1200, defaultRecurringPrice: 99 }, updatedAt: new Date().toISOString() };
}
try {
  await waitForServer();
  const connectionResponse = await fetch(`http://127.0.0.1:${port}/api/connection`);
  assert.equal(connectionResponse.status, 200);
  const connection = await connectionResponse.json();
  assert.equal(connection.ok, true);
  assert.equal(connection.version, '0.6.0');
  assert.equal(connection.desktopUrl, `http://localhost:${port}`);
  assert.ok(Array.isArray(connection.phoneUrls));

  const appResponse = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(appResponse.status, 200);
  assert.match(await appResponse.text(), /data-view="connection"/);

  const unauthorized = await fetch(`http://127.0.0.1:${port}/api/workspace?workspaceId=workspace_test_1234`);
  assert.equal(unauthorized.status, 401);

  const admin = await login('admin@growth.local', 'Admin123!');
  const regular = await login('user@growth.local', 'User123!');
  assert.equal(admin.user.role, 'admin'); assert.equal(regular.user.role, 'member');
  assert.ok(admin.refreshToken); assert.equal(admin.token.split('.').length, 3);
  const refreshResponse = await fetch(`http://127.0.0.1:${port}/api/auth/refresh`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ refreshToken: regular.refreshToken }) });
  assert.equal(refreshResponse.status, 200); const refreshed = await refreshResponse.json(); assert.equal(refreshed.token.split('.').length, 3); assert.notEqual(refreshed.refreshToken, regular.refreshToken);

  const userWorkspace = 'workspace_user_1234';
  const first = await fetch(`http://127.0.0.1:${port}/api/sync`, { method: 'POST', headers: { authorization: `Bearer ${regular.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: userWorkspace, baseVersion: 0, operations: [], snapshot: snapshot(userWorkspace) }) });
  assert.equal(first.status, 200); const firstJson = await first.json(); assert.equal(firstJson.version, 1);
  assert.equal(firstJson.user.workspaceId, userWorkspace);

  const regularSecondDevice = await login('user@growth.local', 'User123!');
  assert.equal(regularSecondDevice.user.workspaceId, userWorkspace);
  const secondDevicePull = await fetch(`http://127.0.0.1:${port}/api/workspace?workspaceId=${userWorkspace}`, { headers: { authorization: `Bearer ${regularSecondDevice.token}` } });
  assert.equal(secondDevicePull.status, 200);
  const secondDeviceWorkspace = await secondDevicePull.json();
  assert.equal(secondDeviceWorkspace.version, 1);

  const forbiddenApprovalSnapshot = snapshot(userWorkspace);
  forbiddenApprovalSnapshot.projects = [{ id: 'project_forbidden_1', businessId: 'lead_12345678', businessName: 'Restricted Project', template: 'local-service', specification: { schemaVersion: '1.0.0', business: { id: 'lead_12345678', name: 'Restricted', category: 'Service', city: 'Vilnius', website: '', phone: '', description: '', source: 'test', evidenceState: 'observed', contentState: 'client-supplied', createdAt: new Date().toISOString() }, template: 'local-service', templateVersion: '0.6.0', rendererVersion: '0.6.0', style: 'clean', accent: '#d4875a', offer: 'Contact', cta: 'Contact us', services: [], facts: [], truthState: 'generated-draft' }, html: '<html></html>', status: 'published', createdAt: new Date().toISOString() }];
  const forbiddenApproval = await fetch(`http://127.0.0.1:${port}/api/sync`, { method: 'POST', headers: { authorization: `Bearer ${regular.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: userWorkspace, baseVersion: 1, operations: [], snapshot: forbiddenApprovalSnapshot }) });
  assert.equal(forbiddenApproval.status, 403);

  const forbiddenOther = await fetch(`http://127.0.0.1:${port}/api/sync`, { method: 'POST', headers: { authorization: `Bearer ${regular.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: 'workspace_other_1234', baseVersion: 0, operations: [], snapshot: snapshot('workspace_other_1234') }) });
  assert.equal(forbiddenOther.status, 403);

  const adminSummary = await fetch(`http://127.0.0.1:${port}/api/admin/summary`, { headers: { authorization: `Bearer ${admin.token}` } });
  assert.equal(adminSummary.status, 200); const summary = await adminSummary.json(); assert.equal(summary.workspaces, 1); assert.ok(summary.modules.includes('Specification REST API'));

  const alignmentResponse = await fetch(`http://127.0.0.1:${port}/api/spec-alignment?workspaceId=${userWorkspace}`, { headers: { authorization: `Bearer ${regular.token}` } });
  assert.equal(alignmentResponse.status, 200); const alignment = await alignmentResponse.json(); assert.equal(alignment.specification, 'SPEC-USEO-2025-001');

  const businessCreateResponse = await fetch(`http://127.0.0.1:${port}/api/businesses`, { method: 'POST', headers: { authorization: `Bearer ${regular.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: userWorkspace, name: 'Spec Test Business', category: 'Restaurant', city: 'Vilnius', phone: '+37060000000' }) });
  assert.equal(businessCreateResponse.status, 201); const businessCreated = await businessCreateResponse.json();
  const scanResponse = await fetch(`http://127.0.0.1:${port}/api/scans`, { method: 'POST', headers: { authorization: `Bearer ${regular.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: userWorkspace, businessId: businessCreated.business.id, audit: { seoScore: 50, mobileScore: 60, gbpScore: 3, competitorSeoScore: 75, hasSchema: false, metaDescriptionPresent: false, faqPresent: false, analyticsPresent: false } }) });
  assert.equal(scanResponse.status, 201); const scanPayload = await scanResponse.json(); assert.equal(scanPayload.scan.status, 'completed'); assert.equal(scanPayload.result.dossier.type, 'UnifiedDossier'); assert.ok(scanPayload.result.tasks.length > 0);
  const dossierResponse = await fetch(`http://127.0.0.1:${port}/api/businesses/${businessCreated.business.id}/dossier?workspaceId=${userWorkspace}`, { headers: { authorization: `Bearer ${regular.token}` } }); assert.equal(dossierResponse.status, 200);
  const contentResponse = await fetch(`http://127.0.0.1:${port}/api/content-plan/${businessCreated.business.id}?workspaceId=${userWorkspace}`, { headers: { authorization: `Bearer ${regular.token}` } }); assert.equal(contentResponse.status, 200);
  const aiResponse = await fetch(`http://127.0.0.1:${port}/api/ai/generate`, { method:'POST', headers:{ authorization:`Bearer ${regular.token}`, 'content-type':'application/json' }, body:JSON.stringify({ workspaceId:userWorkspace, businessId:businessCreated.business.id, route:'client-review' }) }); assert.equal(aiResponse.status, 202); const aiPayload=await aiResponse.json(); assert.equal(aiPayload.job.status,'paused');

  const viewerCreate = await fetch(`http://127.0.0.1:${port}/api/admin/users`, { method:'POST', headers:{ authorization:`Bearer ${admin.token}`, 'content-type':'application/json' }, body:JSON.stringify({ name:'Read Only', email:'viewer@example.test', role:'viewer', password:'Viewer123!' }) });
  assert.equal(viewerCreate.status, 201);
  const viewer = await login('viewer@example.test','Viewer123!'); assert.equal(viewer.user.role,'viewer');
  const viewerWrite = await fetch(`http://127.0.0.1:${port}/api/businesses`, { method:'POST', headers:{ authorization:`Bearer ${viewer.token}`, 'content-type':'application/json' }, body:JSON.stringify({ workspaceId:userWorkspace, name:'Denied' }) }); assert.equal(viewerWrite.status,403);

  const regularAdminDenied = await fetch(`http://127.0.0.1:${port}/api/admin/users`, { headers: { authorization: `Bearer ${regular.token}` } });
  assert.equal(regularAdminDenied.status, 403);

  const devicesResponse = await fetch(`http://127.0.0.1:${port}/api/admin/devices`, { headers: { authorization: `Bearer ${admin.token}` } });
  assert.equal(devicesResponse.status, 200);
  const devices = await devicesResponse.json();
  assert.ok(devices.devices.some(device => device.userId === regular.user.id));

  const legacyWorkspace = 'workspace_legacy_1234';
  const legacy = await fetch(`http://127.0.0.1:${port}/api/sync`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: legacyWorkspace, baseVersion: 0, operations: [], snapshot: snapshot(legacyWorkspace) }) });
  assert.equal(legacy.status, 200);
  console.log('Role-enabled local cloud validation passed.');
} finally {
  child.kill('SIGTERM');
  fs.rmSync(dataDir, { recursive: true, force: true });
}
