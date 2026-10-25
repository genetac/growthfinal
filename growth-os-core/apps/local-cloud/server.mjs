import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { validateWorkspaceSnapshot } from '../../packages/contracts/runtime.mjs';
import { createSpecificationApi } from './spec-api.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const staticRoot = path.resolve(__dirname, './static');
const dataRoot = path.resolve(process.env.GROWTH_OS_DATA_DIR || path.join(__dirname, 'data'));
const workspaceRoot = path.join(dataRoot, 'workspaces');
const usersFile = path.join(dataRoot, 'users.json');
const sessionSecretFile = path.join(dataRoot, 'session-secret.txt');
const host = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT || 4173);
const maxBodyBytes = 12 * 1024 * 1024;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const DEVICE_TTL_MS = 24 * 60 * 60 * 1000;
const serverStartedAt = new Date().toISOString();
const recentDevices = new Map();
fs.mkdirSync(workspaceRoot, { recursive: true });

function tokenFile() { return path.join(dataRoot, 'device-token.txt'); }
function loadDeviceToken() {
  if (process.env.GROWTH_OS_TOKEN) return process.env.GROWTH_OS_TOKEN;
  fs.mkdirSync(dataRoot, { recursive: true });
  if (fs.existsSync(tokenFile())) return fs.readFileSync(tokenFile(), 'utf8').trim();
  const token = crypto.randomBytes(18).toString('base64url');
  fs.writeFileSync(tokenFile(), token, { mode: 0o600 });
  return token;
}
function loadSessionSecret() {
  if (process.env.GROWTH_OS_SESSION_SECRET) return process.env.GROWTH_OS_SESSION_SECRET;
  if (fs.existsSync(sessionSecretFile)) return fs.readFileSync(sessionSecretFile, 'utf8').trim();
  const secret = crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(sessionSecretFile, secret, { mode: 0o600 });
  return secret;
}
const deviceToken = loadDeviceToken();
const sessionSecret = loadSessionSecret();

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, record) {
  const actual = crypto.scryptSync(String(password), record.passwordSalt, 64);
  const expected = Buffer.from(record.passwordHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role, active: user.active !== false, workspaceId: user.workspaceId || null, createdAt: user.createdAt };
}
function seedUsers() {
  const now = new Date().toISOString();
  const adminPassword = process.env.GROWTH_OS_ADMIN_PASSWORD || 'Admin123!';
  const userPassword = process.env.GROWTH_OS_USER_PASSWORD || 'User123!';
  const adminHash = hashPassword(adminPassword);
  const userHash = hashPassword(userPassword);
  const users = [
    { id: 'user_admin_demo', name: 'Platform Admin', email: 'admin@growth.local', role: 'admin', active: true, workspaceId: null, passwordSalt: adminHash.salt, passwordHash: adminHash.hash, createdAt: now },
    { id: 'user_regular_demo', name: 'Regular User', email: 'user@growth.local', role: 'member', active: true, workspaceId: null, passwordSalt: userHash.salt, passwordHash: userHash.hash, createdAt: now }
  ];
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), { mode: 0o600 });
  return users;
}
function loadUsers() {
  try {
    if (!fs.existsSync(usersFile)) return seedUsers();
    const parsed = JSON.parse(fs.readFileSync(usersFile, 'utf8'));
    return Array.isArray(parsed) ? parsed : seedUsers();
  } catch { return seedUsers(); }
}
let users = loadUsers();
function saveUsers() { fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), { mode: 0o600 }); }

const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.json', 'application/json; charset=utf-8'], ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.png', 'image/png'], ['.svg', 'image/svg+xml'], ['.ico', 'image/x-icon']
]);

function json(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(payload));
}
function unauthorized(res, cors = {}) { json(res, 401, { ok: false, error: 'unauthorized' }, cors); }
function forbidden(res, cors = {}) { json(res, 403, { ok: false, error: 'forbidden' }, cors); }
function timingSafeTextEqual(aText, bText) {
  const a = Buffer.from(String(aText || '')); const b = Buffer.from(String(bText || ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}
function base64url(input) { return Buffer.from(input).toString('base64url'); }
function signSession(payload) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify({ iss: 'growth-os-local', aud: 'growth-os-workspace', iat: Math.floor(Date.now()/1000), ...payload }));
  const signingInput = `${header}.${body}`;
  const signature = crypto.createHmac('sha256', sessionSecret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}
function readSession(token) {
  const [header, body, signature] = String(token || '').split('.');
  if (!header || !body || !signature) return null;
  const signingInput = `${header}.${body}`;
  const expected = crypto.createHmac('sha256', sessionSecret).update(signingInput).digest('base64url');
  if (!timingSafeTextEqual(signature, expected)) return null;
  try {
    const headerData = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (headerData.alg !== 'HS256' || headerData.typ !== 'JWT') return null;
    if (payload.iss !== 'growth-os-local' || payload.aud !== 'growth-os-workspace') return null;
    if (payload.kind !== 'access' || !payload.exp || Math.floor(Date.now()/1000) > payload.exp) return null;
    const user = users.find(item => item.id === payload.sub && item.active !== false);
    return user ? { kind: 'session', user } : null;
  } catch { return null; }
}
function readRefreshToken(token) {
  const [header, body, signature] = String(token || '').split('.');
  if (!header || !body || !signature) return null;
  const signingInput = `${header}.${body}`;
  const expected = crypto.createHmac('sha256', sessionSecret).update(signingInput).digest('base64url');
  if (!timingSafeTextEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.kind !== 'refresh' || payload.iss !== 'growth-os-local' || payload.aud !== 'growth-os-workspace' || Math.floor(Date.now()/1000) > payload.exp) return null;
    return users.find(item => item.id === payload.sub && item.active !== false) || null;
  } catch { return null; }
}
function issueSessionTokens(user) {
  return {
    token: signSession({ sub: user.id, role: user.role, kind: 'access', exp: Math.floor((Date.now() + SESSION_TTL_MS) / 1000) }),
    refreshToken: signSession({ sub: user.id, role: user.role, kind: 'refresh', jti: crypto.randomUUID(), exp: Math.floor((Date.now() + 7 * 24 * 60 * 60 * 1000) / 1000) })
  };
}
function authenticate(req) {
  const raw = req.headers.authorization || '';
  const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
  if (timingSafeTextEqual(token, deviceToken)) return { kind: 'device', user: { id: 'device_admin', name: 'Device Admin', email: 'device@local', role: 'admin', active: true, workspaceId: null } };
  return readSession(token);
}
function requireAdmin(principal, res, cors) {
  if (!principal || principal.user.role !== 'admin') { forbidden(res, cors); return false; }
  return true;
}
function safeWorkspaceId(value) {
  const id = String(value || '');
  return /^[a-zA-Z0-9_-]{8,160}$/.test(id) ? id : '';
}
function canAccessWorkspace(principal, id, bind = false) {
  if (!principal) return false;
  if (principal.user.role === 'admin') return true;
  const live = users.find(item => item.id === principal.user.id);
  if (!live) return false;
  if (!live.workspaceId && bind) { live.workspaceId = id; saveUsers(); principal.user.workspaceId = id; return true; }
  return live.workspaceId === id;
}
function workspacePath(id) { return path.join(workspaceRoot, `${id}.json`); }
function readWorkspace(id) {
  const file = workspacePath(id);
  if (!fs.existsSync(file)) return { version: 0, snapshot: null, updatedAt: null };
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return { version: 0, snapshot: null, updatedAt: null }; }
}
function writeWorkspace(id, record) {
  const file = workspacePath(id); const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2));
  fs.renameSync(tmp, file);
}
function validateRegularUserSnapshot(principal, currentSnapshot, nextSnapshot) {
  if (principal?.user?.role === 'admin' || !currentSnapshot) return { ok: true };
  const currentProjects = new Map((currentSnapshot.projects || []).map(item => [item.id, item]));
  const nextProjects = new Map((nextSnapshot.projects || []).map(item => [item.id, item]));
  const currentProposals = new Map((currentSnapshot.proposals || []).map(item => [item.id, item]));
  const nextProposals = new Map((nextSnapshot.proposals || []).map(item => [item.id, item]));
  const restrictedStatuses = new Set(['approved','ready','published','archived']);
  for (const [id, item] of nextProjects) {
    const previous = currentProjects.get(id);
    if (restrictedStatuses.has(item.status) && previous?.status !== item.status) return { ok: false, message: 'Administrator rights are required to approve, prepare, publish, or archive website projects.' };
    if (!previous && restrictedStatuses.has(item.status)) return { ok: false, message: 'Regular Users may create only draft or review website projects.' };
  }
  for (const [id, item] of nextProposals) {
    const previous = currentProposals.get(id);
    if (item.status === 'accepted' && previous?.status !== 'accepted') return { ok: false, message: 'Administrator rights are required to record proposal acceptance.' };
  }
  const protectedCollections = ['leads','intakes','projects','proposals'];
  for (const collection of protectedCollections) {
    const currentIds = new Set((currentSnapshot[collection] || []).map(item => item.id));
    const nextIds = new Set((nextSnapshot[collection] || []).map(item => item.id));
    for (const id of currentIds) if (!nextIds.has(id)) return { ok: false, message: 'Administrator rights are required to delete synchronized records.' };
  }
  return { ok: true };
}

function sanitizeSnapshot(snapshot) {
  const copy = structuredClone(snapshot);
  if (copy.settings) {
    delete copy.settings.syncToken;
    delete copy.settings.syncEndpoint;
    delete copy.settings.autoSync;
  }
  delete copy.sync;
  return copy;
}
async function readBody(req) {
  const chunks = []; let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBodyBytes) throw Object.assign(new Error('Payload too large'), { statusCode: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
const allowedOrigins = new Set(String(process.env.GROWTH_OS_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean));
function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin) return {};
  const hostOrigin = `http://${req.headers.host || `localhost:${port}`}`;
  if (origin !== hostOrigin && !allowedOrigins.has(origin)) return {};
  return { 'access-control-allow-origin': origin, 'vary': 'origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS' };
}
const rateBuckets = new Map();
function rateLimit(req, pathname) {
  const ip = String(req.socket.remoteAddress || 'unknown');
  const key = `${ip}:${pathname === '/api/auth/login' ? 'login' : 'api'}`;
  const windowMs = 60_000; const limit = pathname === '/api/auth/login' ? 20 : 300; const time = Date.now();
  const bucket = rateBuckets.get(key) || { start: time, count: 0 };
  if (time - bucket.start >= windowMs) { bucket.start = time; bucket.count = 0; }
  bucket.count += 1; rateBuckets.set(key, bucket);
  return { allowed: bucket.count <= limit, retryAfter: Math.max(1, Math.ceil((bucket.start + windowMs - time) / 1000)) };
}

function requestIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = forwarded || req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '') || 'unknown';
}
function deviceFamily(userAgent = '') {
  const ua = String(userAgent).toLowerCase();
  if (/ipad|tablet/.test(ua)) return 'tablet';
  if (/iphone|android|mobile/.test(ua)) return 'phone';
  return 'desktop';
}
function recordDevice(req, principal = null) {
  const ip = requestIp(req);
  const userAgent = String(req.headers['user-agent'] || 'Unknown browser').slice(0, 240);
  const family = deviceFamily(userAgent);
  const userId = principal?.user?.id || 'anonymous';
  const key = crypto.createHash('sha256').update(`${userId}|${ip}|${userAgent}`).digest('hex').slice(0, 24);
  recentDevices.set(key, {
    id: key,
    userId: principal?.user?.id || null,
    userName: principal?.user?.name || 'Not signed in',
    email: principal?.user?.email || '',
    role: principal?.user?.role || 'guest',
    family,
    ip,
    userAgent,
    lastSeenAt: new Date().toISOString()
  });
  const cutoff = Date.now() - DEVICE_TTL_MS;
  for (const [deviceKey, item] of recentDevices) if (Date.parse(item.lastSeenAt) < cutoff) recentDevices.delete(deviceKey);
  return recentDevices.get(key);
}
function deviceSummaries() {
  return [...recentDevices.values()].sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
}
function connectionPayload(req) {
  const urls = lanUrls();
  const requester = recordDevice(req, null);
  return {
    ok: true,
    service: 'growth-os-local-cloud',
    version: '0.6.0',
    serverStartedAt,
    serverTime: new Date().toISOString(),
    desktopUrl: `http://localhost:${port}`,
    phoneUrls: urls,
    preferredPhoneUrl: urls[0] || '',
    sameWifiRequired: true,
    requester: { family: requester.family, ip: requester.ip },
    currentUrl: `http://${req.headers.host || `localhost:${port}`}`
  };
}
function workspaceSummaries() {
  return fs.readdirSync(workspaceRoot).filter(name => name.endsWith('.json')).map(name => {
    const id = name.slice(0, -5); const record = readWorkspace(id); const snapshot = record.snapshot || {};
    return { id, version: record.version, updatedAt: record.updatedAt, workspaceName: snapshot.settings?.workspaceName || 'Unnamed workspace', leads: snapshot.leads?.length || 0, intakes: snapshot.intakes?.length || 0, proposals: snapshot.proposals?.length || 0, projects: snapshot.projects?.length || 0, published: snapshot.projects?.filter(item => item.status === 'published').length || 0 };
  }).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}
const specificationApi = createSpecificationApi({ json, readBody, readWorkspace, writeWorkspace, safeWorkspaceId, canAccessWorkspace, workspaceSummaries, publicUser });

async function api(req, res, url) {
  const cors = corsHeaders(req);
  const rate = rateLimit(req, url.pathname);
  if (!rate.allowed) { json(res, 429, { ok: false, error: 'rate_limited' }, { ...cors, 'retry-after': String(rate.retryAfter) }); return true; }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return true; }
  if (url.pathname === '/api/health' && req.method === 'GET') {
    json(res, 200, { ok: true, service: 'growth-os-local-cloud', version: '0.6.0', serverTime: new Date().toISOString(), roles: ['admin', 'member', 'viewer'], phoneConnection: true }, cors); return true;
  }
  if (url.pathname === '/api/connection' && req.method === 'GET') {
    json(res, 200, connectionPayload(req), cors); return true;
  }
  if (url.pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const body = await readBody(req); const email = String(body.email || '').trim().toLowerCase();
      const user = users.find(item => item.email.toLowerCase() === email && item.active !== false);
      if (!user || !verifyPassword(body.password || '', user)) { unauthorized(res, cors); return true; }
      const tokens = issueSessionTokens(user);
      recordDevice(req, { kind: 'session', user });
      json(res, 200, { ok: true, ...tokens, user: publicUser(user), expiresInSeconds: SESSION_TTL_MS / 1000 }, cors); return true;
    } catch (error) { json(res, 400, { ok: false, error: 'invalid_request', message: error.message }, cors); return true; }
  }
  if (url.pathname === '/api/auth/refresh' && req.method === 'POST') {
    try {
      const body = await readBody(req); const user = readRefreshToken(body.refreshToken);
      if (!user) { unauthorized(res, cors); return true; }
      const tokens = issueSessionTokens(user);
      json(res, 200, { ok: true, ...tokens, user: publicUser(user), expiresInSeconds: SESSION_TTL_MS / 1000 }, cors); return true;
    } catch (error) { json(res, 400, { ok: false, error: 'invalid_request', message: error.message }, cors); return true; }
  }
  if (!url.pathname.startsWith('/api/')) return false;
  const principal = authenticate(req);
  if (!principal) { unauthorized(res, cors); return true; }
  recordDevice(req, principal);
  if (principal.user.role === 'viewer' && ['POST','PUT','PATCH','DELETE'].includes(req.method || '')) { forbidden(res, cors); return true; }
  if (url.pathname === '/api/auth/me' && req.method === 'GET') {
    json(res, 200, { ok: true, user: publicUser(principal.user) }, cors); return true;
  }
  if (await specificationApi(req, res, url, principal, cors)) return true;
  if (url.pathname === '/api/admin/summary' && req.method === 'GET') {
    if (!requireAdmin(principal, res, cors)) return true;
    const workspaces = workspaceSummaries();
    json(res, 200, { ok: true, version: '0.6.0', users: users.length, activeUsers: users.filter(item => item.active !== false).length, workspaces: workspaces.length, leads: workspaces.reduce((sum, item) => sum + item.leads, 0), intakes: workspaces.reduce((sum, item) => sum + item.intakes, 0), proposals: workspaces.reduce((sum, item) => sum + item.proposals, 0), projects: workspaces.reduce((sum, item) => sum + item.projects, 0), published: workspaces.reduce((sum, item) => sum + item.published, 0), modules: ['Chrome extension', 'Mobile/Desktop PWA', 'Guided delivery workflow', 'Client intake and camera assets', 'Specification REST API', 'Shared contracts', 'Website builder', 'Proposal workflow', 'Approval and publication tracking', 'Phone connection monitor'] }, cors); return true;
  }
  if (url.pathname === '/api/admin/users' && req.method === 'GET') {
    if (!requireAdmin(principal, res, cors)) return true;
    json(res, 200, { ok: true, users: users.map(publicUser) }, cors); return true;
  }
  if (url.pathname === '/api/admin/users' && req.method === 'POST') {
    if (!requireAdmin(principal, res, cors)) return true;
    try {
      const body = await readBody(req); const email = String(body.email || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) { json(res, 422, { ok: false, error: 'invalid_email' }, cors); return true; }
      if (users.some(item => item.email.toLowerCase() === email)) { json(res, 409, { ok: false, error: 'email_exists' }, cors); return true; }
      if (String(body.password || '').length < 8) { json(res, 422, { ok: false, error: 'password_too_short' }, cors); return true; }
      const credentials = hashPassword(body.password); const now = new Date().toISOString();
      const user = { id: `user_${crypto.randomUUID()}`, name: String(body.name || 'User').trim().slice(0, 100), email, role: body.role === 'admin' ? 'admin' : body.role === 'viewer' ? 'viewer' : 'member', active: true, workspaceId: null, passwordSalt: credentials.salt, passwordHash: credentials.hash, createdAt: now };
      users.push(user); saveUsers(); json(res, 201, { ok: true, user: publicUser(user) }, cors); return true;
    } catch (error) { json(res, 400, { ok: false, error: 'invalid_request', message: error.message }, cors); return true; }
  }
  if (url.pathname === '/api/admin/workspaces' && req.method === 'GET') {
    if (!requireAdmin(principal, res, cors)) return true;
    json(res, 200, { ok: true, workspaces: workspaceSummaries() }, cors); return true;
  }
  if (url.pathname === '/api/admin/devices' && req.method === 'GET') {
    if (!requireAdmin(principal, res, cors)) return true;
    json(res, 200, { ok: true, devices: deviceSummaries(), serverTime: new Date().toISOString() }, cors); return true;
  }
  if (url.pathname === '/api/workspace' && req.method === 'GET') {
    const id = safeWorkspaceId(url.searchParams.get('workspaceId'));
    if (!id) { json(res, 400, { ok: false, error: 'invalid_workspace_id' }, cors); return true; }
    if (!canAccessWorkspace(principal, id, false)) { forbidden(res, cors); return true; }
    const record = readWorkspace(id);
    json(res, 200, { ok: true, ...record, serverTime: new Date().toISOString() }, cors); return true;
  }
  if (url.pathname === '/api/sync' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const id = safeWorkspaceId(body.workspaceId);
      if (!id || body.snapshot?.workspaceId !== id) { json(res, 400, { ok: false, error: 'invalid_workspace_id' }, cors); return true; }
      if (!canAccessWorkspace(principal, id, true)) { forbidden(res, cors); return true; }
      const clean = sanitizeSnapshot(body.snapshot);
      const currentBeforeValidation = readWorkspace(id);
      for (const key of ['findings','tasks','dossiers','contentPlans','evidenceBundles','scans','aiJobs','reviews','auditEvents']) {
        if (!Array.isArray(clean[key]) && Array.isArray(currentBeforeValidation.snapshot?.[key])) clean[key] = currentBeforeValidation.snapshot[key];
        else if (!Array.isArray(clean[key])) clean[key] = [];
      }
      clean.version = '0.6.0';
      const validation = validateWorkspaceSnapshot(clean);
      if (!validation.ok) { json(res, 422, { ok: false, error: 'validation_failed', details: validation.errors.slice(0, 30) }, cors); return true; }
      const current = currentBeforeValidation;
      const roleCheck = validateRegularUserSnapshot(principal, current.snapshot, clean);
      if (!roleCheck.ok) { json(res, 403, { ok: false, error: 'forbidden_transition', message: roleCheck.message }, cors); return true; }
      const baseVersion = Number(body.baseVersion || 0);
      if (!body.force && current.version !== baseVersion && current.version !== 0) {
        json(res, 409, { ok: false, error: 'version_conflict', version: current.version, snapshot: current.snapshot, serverTime: new Date().toISOString() }, cors); return true;
      }
      const now = new Date().toISOString();
      const record = { version: current.version + 1, snapshot: { ...clean, updatedAt: now }, updatedAt: now, updatedBy: principal.user.id };
      writeWorkspace(id, record);
      const acceptedOperations = Array.isArray(body.operations) ? body.operations.map(item => item?.id).filter(Boolean).slice(0, 500) : [];
      json(res, 200, { ok: true, ...record, acceptedOperations, serverTime: now, user: publicUser(principal.user) }, cors); return true;
    } catch (error) {
      json(res, error.statusCode || 400, { ok: false, error: 'invalid_request', message: error.message }, cors); return true;
    }
  }
  json(res, 404, { ok: false, error: 'not_found' }, cors); return true;
}
function staticFile(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  const candidate = path.resolve(staticRoot, `.${pathname}`);
  if (!candidate.startsWith(staticRoot + path.sep) && candidate !== path.join(staticRoot, 'index.html')) { res.writeHead(403); res.end('Forbidden'); return; }
  const file = fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : path.join(staticRoot, 'index.html');
  const ext = path.extname(file).toLowerCase();
  const headers = { 'content-type': mime.get(ext) || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; frame-src 'self' blob:; connect-src 'self' http: https:; object-src 'none'; base-uri 'self'; form-action 'self'" };
  if (ext === '.html' || ext === '.js' || ext === '.css' || ext === '.webmanifest') headers['cache-control'] = 'no-cache';
  fs.createReadStream(file).on('error', () => { res.writeHead(500); res.end('Read error'); }).pipe(res.writeHead(200, headers));
}
function lanUrls() {
  const addresses = [];
  let interfaces = {};
  try {
    interfaces = os.networkInterfaces();
  } catch (error) {
    console.warn(`LAN discovery unavailable: ${error?.message || 'network interfaces could not be read'}`);
  }
  for (const entries of Object.values(interfaces)) for (const entry of entries || []) {
    if (entry.family !== 'IPv4' || entry.internal || entry.address.startsWith('169.254.')) continue;
    const rank = entry.address.startsWith('192.168.') ? 0 : entry.address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(entry.address) ? 2 : 3;
    addresses.push({ address: entry.address, rank });
  }
  return [...new Map(addresses.sort((a, b) => a.rank - b.rank || a.address.localeCompare(b.address)).map(item => [item.address, `http://${item.address}:${port}`])).values()];
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (await api(req, res, url)) return;
  staticFile(req, res, url);
});
server.listen(port, host, () => {
  const phoneUrls = lanUrls();
  console.log('');
  console.log('============================================================');
  console.log(' Growth OS legacy local adapter — API compatibility mode');
  console.log('============================================================');
  console.log(` Status page -> http://localhost:${port}`);
  console.log(' Canonical UI -> run the unified repository root and open /mobile');
  if (phoneUrls.length) phoneUrls.forEach(url => console.log(` Phone       -> ${url}`));
  else console.log(' Phone       -> No LAN address detected. Check Wi-Fi/network.');
  console.log(' Status      -> Open /api/connection for live connection info');
  console.log('------------------------------------------------------------');
  console.log(` Device token-> ${deviceToken}`);
  console.log('============================================================');
  console.log(' This adapter is not the mobile product surface.');
  console.log('');
});
function shutdown() { server.close(() => process.exit(0)); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
