#!/usr/bin/env node
// Prepare a scratch folder with the real Prisma Client generated from a Node kit's schema, so the kit contract
// (tests/client-runtime/node-engagement.mts) can run on Prisma itself instead of the stand-in:
//
//   node scripts/prepare-real-prisma.mjs <extracted-node-kit> [scratch-dir]
//   REAL_PRISMA_DIR=<scratch-dir> node --import tsx node-engagement.mts      (inside the kit, see tests/client-runtime/README.md)
//
// It uses Prisma's Rust-free client (engineType "client") with the libSQL driver adapter, both installed from npm, so no
// engine download from binaries.prisma.sh is needed. Production kits use Prisma's default query engine; this checks the
// kit's queries against real Prisma, not that engine. Nothing here touches the kit or any client data.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, closeSync, openSync } from 'node:fs';
import { join, resolve } from 'node:path';

const kit = resolve(process.argv[2] || '');
const dir = resolve(process.argv[3] || '/tmp/growth-real-prisma');
if (!existsSync(join(kit, 'prisma/schema.prisma'))) { console.error('Usage: node scripts/prepare-real-prisma.mjs <extracted-node-kit> [scratch-dir]'); process.exit(1); }
const version = JSON.parse(readFileSync(join(kit, 'node_modules/@prisma/client/package.json'), 'utf8')).version;
mkdirSync(join(dir, 'prisma'), { recursive: true });
writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'growth-real-prisma', private: true }) + '\n');
const schema = readFileSync(join(kit, 'prisma/schema.prisma'), 'utf8').replace(/generator client \{[^}]*\}/, 'generator client {\n  provider        = "prisma-client-js"\n  previewFeatures = ["driverAdapters", "queryCompiler"]\n  engineType      = "client"\n}');
writeFileSync(join(dir, 'prisma/schema.prisma'), schema);
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
// Node 24 on Windows starts .cmd files only through a shell; the arguments are fixed package names, never user input.
execFileSync(npm, ['install', '--no-audit', '--no-fund', `prisma@${version}`, `@prisma/client@${version}`, `@prisma/adapter-libsql@${version}`, '@libsql/client'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
const fake = join(dir, 'no-engine'); closeSync(openSync(fake, 'w'));
// generate needs no schema or query engine for engineType "client"; pointing the variables at placeholders stops the CLI downloading them.
execFileSync(process.execPath, [join(dir, 'node_modules/prisma/build/index.js'), 'generate'], { cwd: dir, stdio: 'inherit', env: { ...process.env, PRISMA_SCHEMA_ENGINE_BINARY: process.platform === 'win32' ? fake : '/bin/true', PRISMA_QUERY_ENGINE_LIBRARY: fake } });
console.log(JSON.stringify({ status: 'READY', prisma: version, dir }));
