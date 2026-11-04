import test from 'node:test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {clientEngagementOverlay,clientEngagementOverlayDigest} from '../../../lib/client-engagement-overlay.generated.ts';
import {build} from '../../helpers/standalone-crm.mjs';

test('generated CRM or loyalty kits carry the current privacy source and a source digest',()=>{
 for(const runtime of ['node','php'])for(const modules of [['crm'],['loyalty'],['crm','loyalty']]){
  const kit=build(runtime,modules);assert.equal(kit.manifest.engagementOverlay.sha256,clientEngagementOverlayDigest);
  for(const [path,item] of Object.entries(clientEngagementOverlay[runtime]))assert.equal(kit.text(path),item.source,`${runtime} ${modules} ${path}`);
 }
 const plain=build('node',[]);assert.equal(plain.manifest.engagementOverlay,undefined);
});

test('the tracked source overlay is reproducible from the canonical engine and PHP source',()=>{
 const script=new URL('../../../scripts/generate-client-engagement-overlay.mjs',import.meta.url);
 // Revision 2026-11-04: fileURLToPath instead of URL.pathname, which is not a usable path on Windows.
 const run=spawnSync(process.execPath,[fileURLToPath(script),'--check'],{encoding:'utf8'});assert.equal(run.status,0,run.stderr||run.stdout);
});
