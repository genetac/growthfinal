import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const node = process.execPath;
const npm = process.env.npm_execpath;
const windows = process.platform === 'win32';
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

function runNpm(args, options) {
  if (npm) return spawnSync(node, [npm, ...args], options);
  return spawnSync(windows ? 'npm.cmd' : 'npm', args, { ...options, shell: windows });
}

function capture(program, args) {
  const result = spawnSync(program, args, {
    cwd: root, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

function sourceState() {
  const commit = capture('git', ['rev-parse', 'HEAD']);
  const status = capture('git', ['status', '--porcelain=v1', '-z']);
  const diff = commit ? capture('git', ['diff', '--no-ext-diff', '--binary', 'HEAD', '--']) : null;
  return {
    commit,
    dirty: status === null ? null : status.length > 0,
    trackedDiffSha256: diff === null ? null : createHash('sha256').update(diff).digest('hex'),
  };
}

const startedAt = new Date().toISOString();
const source = sourceState();
const php = capture('php', ['-r', 'echo PHP_VERSION;']);
const phpReady = capture('php', ['-r',
  'foreach (["pdo_sqlite","sqlite3","curl","mbstring","openssl","sodium","intl","zip"] as $name) if (!extension_loaded($name)) exit(1); echo "ready";',
]) === 'ready';
const pythonCommand = windows ? 'python' : 'python3';
const python = capture(pythonCommand, ['--version']);
const [major, minor, patch] = process.versions.node.split('.').map(Number);
const nodeReady = major === 24 && (minor > 22 || (minor === 22 && patch >= 1));

const options = { cwd: root, env, stdio: 'inherit' };
const checks = [];
function check(name, command, invoke) {
  const start = Date.now();
  console.log(`\n${name}: ${command}`);
  const result = invoke();
  checks.push({ name, command, exitCode: result.status, signal: result.signal,
    error: result.error?.code ?? null, elapsedMs: Date.now() - start });
}

function npmCheck(name, args) {
  check(name, ['npm', ...args].join(' '), () => runNpm(args, options));
}

npmCheck('typecheck', ['run', 'typecheck']);
npmCheck('lint', ['run', 'lint']);
npmCheck('growth-rules', ['run', 'verify:growth-rules']);
check('generated-packs', 'node scripts/generate-client-module-packs.mjs --check',
  () => spawnSync(node, ['scripts/generate-client-module-packs.mjs', '--check'], options));
check('module-connections', 'node scripts/audit-module-connections.mjs',
  () => spawnSync(node, ['scripts/audit-module-connections.mjs'], options));
check('atlas', 'node scripts/build-atlas.mjs',
  () => spawnSync(node, ['scripts/build-atlas.mjs'], options));
check('current-stage', 'node tests/run-all-tests.cjs',
  () => spawnSync(node, ['tests/run-all-tests.cjs'], options));
npmCheck('regression', ['run', 'test:regression']);
npmCheck('engine', ['--prefix', 'universal-engine', 'test']);
npmCheck('engine-contracts', ['--prefix', 'universal-engine', 'run', 'typecheck']);
npmCheck('docs', ['run', 'verify:docs']);
check('client-kits', `${pythonCommand} scripts/verify-client-kits.py`,
  () => spawnSync(pythonCommand, ['scripts/verify-client-kits.py'], options));

const sourceAtEnd = sourceState();
const sourceUnchanged = JSON.stringify(source) === JSON.stringify(sourceAtEnd);
const passed = Boolean(nodeReady && phpReady && python && sourceUnchanged && checks.every(({ exitCode }) => exitCode === 0));
const receipt = {
  schemaVersion: 1,
  startedAt,
  finishedAt: new Date().toISOString(),
  result: passed ? 'passed' : 'failed',
  scope: 'Local repository verification. Live host and provider acceptance are recorded separately.',
  runtime: { node: process.version, php, python, platform: process.platform, arch: process.arch },
  prerequisites: { nodeReady, phpReady, pythonReady: Boolean(python) },
  source,
  sourceAtEnd,
  sourceUnchanged,
  checks,
};
const directory = join(root, 'test-results', 'verify-all');
mkdirSync(directory, { recursive: true });
const path = join(directory, `${startedAt.replace(/[^\d]/g, '')}-${process.pid}.json`);
writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
console.log(`\nLocal verification ${receipt.result}. Receipt: ${path}`);
process.exitCode = passed ? 0 : 1;
