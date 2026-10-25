import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateLocalProject } from './local-project.mjs';
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, status: ok ? 'PASS' : 'ACTION_REQUIRED', detail }); };
try { validateLocalProject(process.cwd()); check('project', true, 'Package and lockfile match. Scout and Google Places are optional.'); } catch (error) { check('project', false, error.message); }
const [major, minor] = process.versions.node.split('.').map(Number);
check('node', major > 22 || major === 22 && minor >= 13, `Node ${process.versions.node}; project minimum 22.13, Node 24 LTS recommended.`);
try {
  const { chromium } = await import('@playwright/test');
  check('dependencies', true, 'Playwright package is installed.');
  const binaries = [chromium.executablePath(), ...(process.platform === 'win32' ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map(root => resolve(root, 'Google/Chrome/Application/chrome.exe')) : ['/usr/bin/google-chrome', '/opt/google/chrome/chrome'])];
  check('collector-browser', binaries.some(file => existsSync(file)), 'Install pinned Chromium with: npx.cmd playwright install chromium. This check does not launch a browser or certify Maps.');
} catch { check('dependencies', false, 'Install dependencies from this project folder with npm.cmd ci.'); }
console.log(JSON.stringify({ status: checks.every(row => row.status === 'PASS') ? 'READY_FOR_LOCAL_RUN' : 'ACTION_REQUIRED', checks, next: 'npm.cmd run local:start' }, null, 2));
if (checks.some(row => row.status !== 'PASS')) process.exitCode = 1;
