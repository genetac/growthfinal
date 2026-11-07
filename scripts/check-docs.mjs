#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const root = process.cwd();
const ignored = new Set(['.git', 'node_modules', '.sites-runtime', '.wrangler', '.vinext', 'dist', 'artifacts', 'coverage', 'test-results']);
const normalize = (value) => value.split(sep).join('/');
function walk(directory = root) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return ignored.has(entry.name) ? [] : walk(path);
    return entry.isFile() ? [normalize(relative(root, path))] : [];
  });
}
let files;
try {
  files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024,
  }).split('\0').filter(Boolean);
} catch {
  files = walk();
}
const markdown = [...new Set(files)].filter((path) => path.endsWith('.md') && existsSync(resolve(root, path))).sort();
const graph = new Map(markdown.map((path) => [path, new Set()]));
const problems = [];
let localLinks = 0;
for (const path of markdown) {
  const source = readFileSync(resolve(root, path), 'utf8');
  const text = source.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gm, '');
  const targets = [...text.matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g)].map((match) => match[1]);
  targets.push(...[...text.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/gm)].map((match) => match[1]));
  for (const raw of targets) {
    const match = raw.trim().match(/^<([^>]+)>|^(\S+)/);
    const target = match?.[1] ?? match?.[2] ?? '';
    if (!target || target.startsWith('#') || target.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    let clean;
    try { clean = decodeURIComponent(target.split(/[?#]/, 1)[0]); }
    catch { problems.push(`${path}: invalid link encoding: ${target}`); continue; }
    if (clean.includes('\\')) {
      problems.push(`${path}: use / in local Markdown links: ${target}`); continue;
    }
    const absolute = resolve(root, dirname(path), clean);
    const local = normalize(relative(root, absolute));
    if (local.startsWith('../') || local === '..' || !existsSync(absolute)) {
      problems.push(`${path}: broken/outside local link: ${target}`); continue;
    }
    localLinks++;
    const destination = statSync(absolute).isDirectory() ? normalize(join(local, 'README.md')) : local;
    if (graph.has(destination)) graph.get(path).add(destination);
  }
}
const reached = new Set();
const queue = ['README.md', 'AGENTS.md'].filter((path) => graph.has(path));
while (queue.length) {
  const current = queue.pop();
  if (reached.has(current)) continue;
  reached.add(current);
  queue.push(...graph.get(current));
}
for (const path of markdown) if (!reached.has(path)) problems.push(`${path}: Markdown is outside the current documentation reading graph`);

const listed = spawnSync(process.execPath, ['tests/run-all-tests.cjs', '--list'], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
if (listed.status !== 0) problems.push('The canonical test runner could not enumerate its implementations.');
const tests = new Set((listed.stdout || '').trim().split(/\r?\n/).filter(Boolean));
for (const path of tests) {
  const full = resolve(root, path);
  if (!existsSync(full) || statSync(full).size >= 180) continue;
  const text = readFileSync(full, 'utf8').trim();
  const match = text.match(/^(?:await\s+)?import\s*(?:\(\s*)?["']([^"']+)["']\s*\)?\s*;$/)
    ?? text.match(/^require\(\s*["']([^"']+)["']\s*\)\s*;$/);
  if (match) {
    const target = normalize(relative(root, resolve(root, dirname(path), match[1])));
    if (tests.has(target)) problems.push(`${path}: duplicate test alias for already-discovered ${target}`);
  }
}
console.log(JSON.stringify({
  status: problems.length ? 'FAIL' : 'PASS', markdownFiles: markdown.length,
  markdownBytes: markdown.reduce((sum, path) => sum + statSync(resolve(root, path)).size, 0),
  verifiedLocalLinks: localLinks, canonicalTestFiles: tests.size, problems,
}, null, 2));
process.exitCode = problems.length ? 1 : 0;
