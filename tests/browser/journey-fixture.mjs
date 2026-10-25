import { fork } from 'node:child_process';
import { test as extensionTest, expect } from './extension-fixture.mjs';

export const test = extensionTest.extend({
  fixtureApi: async ({}, provide, testInfo) => {
    const child = fork(new URL('./fixture-server.mjs', import.meta.url), [], { silent: true, windowsHide: true });
    let log = ''; child.stdout.on('data', chunk => { log += chunk; }); child.stderr.on('data', chunk => { log += chunk; });
    try {
      const port = await new Promise((accept, reject) => {
        const timer = setTimeout(() => reject(new Error('Isolated fixture backend did not start: ' + log)), 15000);
        child.once('message', value => { clearTimeout(timer); accept(value.port); });
        child.once('error', error => { clearTimeout(timer); reject(error); });
        child.once('exit', code => { clearTimeout(timer); reject(new Error('Fixture backend exited ' + code + ': ' + log)); });
      });
      const origin = `http://127.0.0.1:${port}`;
      await provide({ origin, stats: async () => (await fetch(origin + '/fixture/stats')).json(), control: async input => fetch(origin + '/fixture/control', { method: 'POST', body: JSON.stringify(input) }) });
    } finally {
      await testInfo.attach('isolated-backend-log', { body: log, contentType: 'text/plain' });
      if (child.connected) child.disconnect();
      if (child.exitCode === null) child.kill();
    }
  },
});
export { expect };

export function isWorkspaceApiUrl(url) {
  const origin = new URL(process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4173').origin;
  return url.origin === origin && url.pathname.startsWith('/api/');
}

export async function routeFixtureApi(context, api) {
  await context.route(isWorkspaceApiUrl, async route => {
    const request = route.request();
    const url = new URL(request.url());
    try {
      const response = await fetch(api.origin + url.pathname + url.search, { method: request.method(), headers: { 'content-type': 'application/json' }, ...(request.method() !== 'GET' && request.method() !== 'HEAD' ? { body: request.postData() } : {}) });
      await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
    } catch {
      // A timeout tears down the backend while browser polling may still be in
      // flight. Record a real failure response, never an unhandled rejection or
      // mocked success; a closed target needs no response.
      await route.fulfill({ status: 503, json: { error: 'Isolated test backend is unavailable; request did not complete.' } }).catch(() => {});
    }
  });
}

export async function sendScout(page, extensionId, message) {
  return page.evaluate(({ extensionId, message }) => new Promise((accept, reject) => {
    const timer = setTimeout(() => reject(new Error('Scout fixture message timed out')), 45000);
    chrome.runtime.sendMessage(extensionId, message, response => {
      clearTimeout(timer);
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message)); else accept(response);
    });
  }), { extensionId, message });
}
