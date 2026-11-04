#!/usr/bin/env node
// Rebuild the PHP kits' ready-made pages (public_html/) from the current Node kit source (plan D6, option B).
//
//   node scripts/build-php-member-pages.mjs <installed-node-kit> [real-prisma-dir]
//
// <installed-node-kit> is an extracted Node kit with node_modules installed (npm ci). [real-prisma-dir] is a folder
// prepared by scripts/prepare-real-prisma.mjs (default /tmp/growth-real-prisma). The script:
//   1. copies the kit into a scratch folder and lays the tracked Node overlay and engine over it, so the pages come
//      from this repository's source, not from whatever the kit folder holds;
//   2. points the scratch copy's Prisma at the Rust-free client with libSQL (no engine download) and builds the
//      kit's own seed database from db/seed.sql (the kit's sample content, never client data);
//   3. runs the kit's own scripts/build-static.mjs, which is how the original PHP kits were produced;
//   4. writes client-runtime-adapters/php-member-pages/public_html.zip and manifest.json. The kit builder
//      (scripts/upgrade-client-kits.py) swaps these pages into the PHP kits and refuses a stale export.
//
// Nothing here touches the given kit folder (node_modules are hard-linked, and every replaced package is unlinked
// first) or any client data. The PHP API (public_html/api, .htaccess) is not part of the export: it stays the kit's.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const kit = resolve(process.argv[2] || '');
const prismaDir = resolve(process.argv[3] || '/tmp/growth-real-prisma');
if (!existsSync(join(kit, 'node_modules/next')) || !existsSync(join(kit, 'scripts/build-static.mjs'))) {
  console.error('Usage: node scripts/build-php-member-pages.mjs <installed-node-kit> [real-prisma-dir]\nThe kit needs node_modules (npm ci) and scripts/build-static.mjs.');
  process.exit(1);
}
if (!existsSync(join(prismaDir, 'node_modules/.prisma/client'))) {
  console.error(`No generated Rust-free Prisma Client in ${prismaDir}. Run: node scripts/prepare-real-prisma.mjs ${kit} ${prismaDir}`);
  process.exit(1);
}
const OUT = join(ROOT, 'client-runtime-adapters/php-member-pages');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const log = (m) => console.error(`[php-member-pages] ${m}`);

// The source digest the kit builder checks; it must match the builder's member_pages_source_digest().
const sourceDigest = JSON.parse(execFileSync('python3', [join(ROOT, 'scripts/upgrade-client-kits.py'), '--member-pages-digest'], { encoding: 'utf8' })).sha256;

const work = mkdtempSync(join(tmpdir(), 'growth-php-pages-'));
try {
  log(`scratch ${work}`);
  const skip = new Set(['node_modules', '.next', '.static-build', 'dist-php', 'out', '.git', 'uploads', 'upload']);
  for (const e of readdirSync(kit)) if (!skip.has(e)) cpSync(join(kit, e), join(work, e), { recursive: true });
  rmSync(join(work, 'db'), { recursive: true, force: true });
  mkdirSync(join(work, 'db'));
  cpSync(join(kit, 'db/seed.sql'), join(work, 'db/seed.sql'));
  // 1. Current source: the tracked Node overlay and the engine copy.
  cpSync(join(ROOT, 'client-runtime-adapters/overlays/node'), work, { recursive: true });
  execFileSync('python3', [join(ROOT, 'scripts/upgrade-client-kits.py'), '--emit-engine', work], { stdio: ['ignore', 'ignore', 'inherit'] });
  // Turbopack refuses a symlinked node_modules outside the project, so hard-link a copy.
  execFileSync('cp', ['-al', join(kit, 'node_modules'), join(work, 'node_modules')]);
  // 2. Rust-free Prisma Client + libSQL. Every replaced entry is removed first so the kit's hard-linked files stay untouched.
  const pm = join(prismaDir, 'node_modules');
  for (const name of readdirSync(pm)) {
    if (name.startsWith('.') && name !== '.prisma') continue;
    const scoped = name.startsWith('@') ? readdirSync(join(pm, name)).map((s) => `${name}/${s}`) : [name];
    for (const n of scoped) {
      const target = join(work, 'node_modules', n);
      const replace = n === '.prisma' || n.startsWith('@prisma/') || n.startsWith('@libsql/') || n === 'libsql' || !existsSync(target);
      if (!replace) continue;
      rmSync(target, { recursive: true, force: true });
      cpSync(join(pm, n), target, { recursive: true, dereference: true });
    }
  }
  writeFileSync(join(work, 'src/lib/db.ts'), `import { PrismaClient } from '@prisma/client'
import { PrismaLibSQL } from '@prisma/adapter-libsql'
// Build-only: scripts/build-php-member-pages.mjs reads the sample database through the Rust-free client.
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }
export const db = globalForPrisma.prisma ?? new PrismaClient({ adapter: new PrismaLibSQL({ url: process.env.DATABASE_URL || 'file:./db/custom.db' }) } as never)
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
`);
  const seed = new DatabaseSync(join(work, 'db/custom.db'));
  seed.exec(readFileSync(join(work, 'db/seed.sql'), 'utf8'));
  seed.close();
  // build-static.mjs assembles dist-php/ from php/public and php/app; the PHP side is not taken from here.
  mkdirSync(join(work, 'php/public'), { recursive: true });
  mkdirSync(join(work, 'php/app'), { recursive: true });
  // Windows: creating a directory symlink needs Developer Mode or administrator rights, a junction does not. Only the
  // scratch copy of the kit's build script is changed, and it fails closed if that line is ever different.
  if (process.platform === 'win32') {
    const file = join(work, 'scripts/build-static.mjs'), line = 'fs.symlinkSync(path.join(root, "node_modules"), path.join(work, "node_modules"), "dir");';
    const script = readFileSync(file, 'utf8');
    if (script.split(line).length !== 2) throw Error('Review the kit build script: its node_modules link changed.');
    writeFileSync(file, script.replace(line, line.replace('"dir"', '"junction"')));
  }
  // 3. The kit's own static build.
  log('next build (static export)');
  execFileSync(process.execPath, ['scripts/build-static.mjs'], {
    cwd: work, stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, DATABASE_URL: `file:${join(work, 'db/custom.db')}`, CLIENT_DATA_DIR: join(work, 'db'), NEXT_TELEMETRY_DISABLED: '1' },
  });
  const pub = join(work, 'dist-php/public_html');
  // 4. Deterministic archive: sorted names, fixed dates, no build-time placeholders.
  const files = [];
  (function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.isFile()) files.push(relative(pub, p).split('\\').join('/'));
    }
  })(pub);
  files.sort();
  const bad = files.filter((f) => f.includes('__nera') || f.startsWith('api/') || f === '.htaccess' || /\.(db|sqlite|env)$/.test(f));
  if (bad.length) throw new Error(`unexpected files in the export: ${bad.slice(0, 5).join(', ')}`);
  mkdirSync(OUT, { recursive: true });
  const listing = join(work, 'files.txt');
  writeFileSync(listing, files.join('\n') + '\n');
  rmSync(join(OUT, 'public_html.zip'), { force: true });
  execFileSync('python3', ['-c', `
import sys,zipfile
src,listing,out=sys.argv[1:4]
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for name in open(listing).read().split():
    i=zipfile.ZipInfo(name,(2026,10,24,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16
    z.writestr(i,open(src+'/'+name,'rb').read())
`, pub, listing, join(OUT, 'public_html.zip')]);
  const zip = readFileSync(join(OUT, 'public_html.zip'));
  const next = JSON.parse(readFileSync(join(kit, 'node_modules/next/package.json'), 'utf8')).version;
  const manifest = {
    schemaVersion: 1,
    purpose: 'Ready-made pages for the PHP kits, built from the Node kit source (plan D6, option B). The PHP API is not included.',
    sourceSha256: sourceDigest,
    archiveSha256: sha(zip),
    files: files.length,
    bytes: files.reduce((n, f) => n + statSync(join(pub, f)).size, 0),
    builtWith: { next, prisma: 'Rust-free client with libSQL, build only', data: 'the kit sample database from db/seed.sql' },
    rebuild: 'node scripts/build-php-member-pages.mjs <installed-node-kit> [real-prisma-dir]',
  };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'BUILT', ...manifest }));
} finally {
  if (!process.env.KEEP_SCRATCH) rmSync(work, { recursive: true, force: true });
}
