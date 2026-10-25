// SEC-001 manifest least-privilege regression suite.
//
// Original failure (audit E2): manifest.json granted `https://*/*` + `http://*/*`
// as install-time host_permissions, nullifying the enumerated research/AI/loopback
// origins and giving the extension (with `scripting` + `tabs`) injection and read
// access to every http(s) page with zero additional consent.
//
// Corrected behavior: universal origins live in `optional_host_permissions` only;
// the runtime's existing just-in-time flow (sidepanel requestWebsiteAuditPermission
// + background siteAuditPermission gates) activates the Chrome permission prompt on
// user action and every ungated path degrades fail-closed.
//
// These tests are behavioral where a behavior exists to observe (the permission
// request flow, executed with a simulated chrome.permissions) and contractual
// where the artifact is declarative (the manifest itself). They deliberately
// fail if universal origins are ever re-promoted to install-time grants.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const background = readFileSync(path.join(root, 'background.js'), 'utf8');
const sidepanel = readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

const UNIVERSAL = ['https://*/*', 'http://*/*'];
const installGranted = manifest.host_permissions || [];
const optionalGranted = manifest.optional_host_permissions || [];

test('SEC-001 negative regression: no universal http(s) origin is an install-time host permission', () => {
  for (const pattern of UNIVERSAL) {
    assert.ok(
      !installGranted.includes(pattern),
      `universal origin ${pattern} must not be install-granted in host_permissions (least-privilege regression)`
    );
  }
});

test('SEC-001: universal website access stays reachable as a just-in-time optional grant', () => {
  for (const pattern of UNIVERSAL) {
    assert.ok(
      optionalGranted.includes(pattern),
      `universal origin ${pattern} must be declared in optional_host_permissions so the runtime just-in-time request can grant it`
    );
  }
});

test('SEC-001: the enumerated install-time research, AI-provider and loopback origins remain granted', () => {
  // Core collection surfaces the scan pipeline depends on at install time.
  const requiredByFeature = {
    'Google Maps/Search content-script and organic-evidence targets': [
      'https://www.google.com/*',
      'https://maps.google.com/*',
      'https://www.google.lt/*',
      'https://maps.google.lt/*',
      'https://www.google.co.uk/*',
      'https://maps.google.co.uk/*',
      'https://consent.google.com/*',
      'https://search.google.com/*',
    ],
    'Google API family (Places / PageSpeed / CrUX / Analytics / Gemini)': [
      'https://www.googleapis.com/*',
      'https://places.googleapis.com/*',
      'https://generativelanguage.googleapis.com/*',
      'https://chromeuxreport.googleapis.com/*',
      'https://analyticsdata.googleapis.com/*',
      'https://analyticsadmin.googleapis.com/*',
    ],
    'AI provider endpoints': [
      'https://api.openai.com/*',
      'https://api.anthropic.com/*',
      'https://api.groq.com/*',
      'https://openrouter.ai/*',
      'https://api.mistral.ai/*',
      'https://api.deepseek.com/*',
      'https://ollama.com/*',
    ],
    'Identity research and social-profile discovery': [
      'https://*.supabase.co/*',
      'https://*.facebook.com/*',
      'https://*.instagram.com/*',
      'https://rekvizitai.vz.lt/*',
      'https://rekvizitai.lt/*',
    ],
    'Loopback sidecar + hosted-app handoff': [
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
  };
  for (const [feature, origins] of Object.entries(requiredByFeature)) {
    for (const origin of origins) {
      assert.ok(
        installGranted.includes(origin),
        `${feature}: required origin ${origin} missing from host_permissions`
      );
    }
  }
});

test('SEC-001 behavioral: every runtime permissions.request origin set is satisfiable by optional_host_permissions', () => {
  // chrome.permissions.request only succeeds for origin patterns the manifest
  // declares as optional; if the runtime ever requests something undeclared,
  // the just-in-time grant silently breaks — make that a test failure here.
  const callSites = [];
  for (const [name, source] of [['background.js', background], ['sidepanel.js', sidepanel]]) {
    const pattern = /permissions\.(request|contains)\(\s*\{\s*origins:\s*\[([^\]]*)\]/g;
    let match;
    while ((match = pattern.exec(source)) !== null) {
      const origins = [...match[2].matchAll(/(['"])([^'"]+)\1/g)].map((m) => m[2]);
      assert.ok(origins.length > 0, `${name}: permissions.${match[1]} call with no parseable origins`);
      callSites.push({ file: name, kind: match[1], origins });
    }
  }
  assert.ok(callSites.length >= 5, 'expected the SEC-001 permission call sites to still exist in runtime code');
  for (const site of callSites) {
    if (site.kind === 'request') {
      for (const origin of site.origins) {
        assert.ok(
          optionalGranted.includes(origin),
          `${site.file}: permissions.request origin ${origin} is not declared in optional_host_permissions — the user-facing grant would fail`
        );
      }
    } else {
      for (const origin of site.origins) {
        assert.ok(
          installGranted.includes(origin) || optionalGranted.includes(origin),
          `${site.file}: permissions.contains origin ${origin} is neither install-granted nor optional — the gate would be permanently closed`
        );
      }
    }
  }
});

test('SEC-001 behavioral: sidepanel just-in-time flow requests only when ungranted and reports denial fail-closed', async () => {
  const fnMatch = sidepanel.match(/async function requestWebsiteAuditPermissionV9569\(\) \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'requestWebsiteAuditPermissionV9569 not found in sidepanel.js');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(`${fnMatch[0]}\nglobalThis.requestWebsiteAuditPermissionV9569 = requestWebsiteAuditPermissionV9569;`, sandbox);
  const runWith = (permissions) => {
    sandbox.chrome = { permissions };
    return vm.runInContext('requestWebsiteAuditPermissionV9569()', sandbox);
  };

  // Scenario 1: ungranted + user accepts the prompt → granted.
  let requested = 0;
  const grantedResult = await runWith({
    contains: async () => false,
    request: async () => { requested += 1; return true; },
  });
  assert.equal(grantedResult.granted, true, 'user-accepted prompt must yield granted=true');
  assert.equal(grantedResult.error, '');
  assert.equal(requested, 1, 'an ungranted origin must trigger exactly one permission request');

  // Scenario 2: ungranted + user denies the prompt → fail-closed, no throw.
  const deniedResult = await runWith({
    contains: async () => false,
    request: async () => false,
  });
  assert.equal(deniedResult.granted, false, 'user-denied prompt must yield granted=false (fail-closed)');
  assert.equal(deniedResult.error, '');

  // Scenario 3: already granted → no duplicate prompt.
  let secondRequest = 0;
  const cachedResult = await runWith({
    contains: async () => true,
    request: async () => { secondRequest += 1; return true; },
  });
  assert.equal(cachedResult.granted, true, 'already-granted state must short-circuit to granted=true');
  assert.equal(secondRequest, 0, 'an already-granted origin must NOT trigger another permission request');

  // Scenario 4: Chrome throws (no user gesture) → structured error, no crash.
  const errorResult = await runWith({
    contains: async () => { throw new Error('This function must be called during a user gesture'); },
    request: async () => false,
  });
  assert.equal(errorResult.granted, false, 'chrome failure must yield granted=false');
  assert.match(errorResult.error, /user gesture/, 'chrome failure must surface a structured error message');
});
