#!/usr/bin/env node
// Install the committed npm lock using the Node executable already selected by
// the user. Never rely on Windows shell quoting, npx downloads or a Bun lock.
import {spawnSync} from 'node:child_process';
import {existsSync,realpathSync} from 'node:fs';
import {delimiter,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
if(Number(process.versions.node.split('.')[0])<24)throw Error('Install Node 24 LTS before setting up this client kit.');
if(!existsSync(join(root,'package-lock.json')))throw Error('The client kit is missing its npm lockfile. Download a complete adapter 3 or later package.');
const candidates=[process.env.npm_execpath,join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),join(dirname(dirname(realpathSync(process.execPath))),'lib/node_modules/npm/bin/npm-cli.js')];
for(const entry of (process.env.PATH||'').split(delimiter)){for(const name of ['npm','npm.cmd']){const executable=join(entry,name);if(!existsSync(executable))continue;const base=dirname(realpathSync(executable));candidates.push(join(base,'npm-cli.js'),join(base,'node_modules/npm/bin/npm-cli.js'),join(base,'../lib/node_modules/npm/bin/npm-cli.js'));}}
const npm=candidates.find(path=>path&&path.endsWith('npm-cli.js')&&existsSync(path));
if(!npm)throw Error('npm was not found beside Node. Install the official Node 24 LTS distribution, then run npm.cmd ci on Windows or npm ci on Linux/macOS.');
const result=spawnSync(process.execPath,[npm,'ci'],{cwd:root,stdio:'inherit',shell:false});
if(result.error)console.error('Dependency installation could not start. Run npm ci in this extracted client folder.');
process.exitCode=result.status??1;
