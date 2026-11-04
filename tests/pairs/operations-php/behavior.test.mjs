import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {OperationsStore} from '../../../client-runtime-adapters/modules/operations/store.ts';

// Each runtime writes real backup files into its own folder; names, byte sizes and file hashes legitimately differ by SQLite build.
function folders(t){const n=mkdtempSync(join(tmpdir(),'ops-node-')),p=mkdtempSync(join(tmpdir(),'ops-php-'));t.after(()=>{rmSync(n,{recursive:true,force:true});rmSync(p,{recursive:true,force:true});});
 return {node:n,php:p,opts:{create:(db,tenant)=>new OperationsStore(db,tenant,{dbFile:join(n,'engagement.db'),backupDir:join(n,'backups')}),env:{ENGAGEMENT_DB:join(p,'engagement.db'),GROWTH_BACKUP_DIR:join(p,'backups')},mask:['file','bytes','sha256']}};}
test('PHP operations takes consistent backups with manifests and retention, drills a restore on a copy and reports health like Node',async t=>{
 const f=folders(t);
 const steps=[
  {as:'staff',query:{query:'health'}},
  {public:true,query:{query:'status'}},
  {as:'owner',body:{action:'configure',keep:2,maxAgeHours:24}},
  {as:'owner',now:'2026-11-03T01:00:00.000Z',body:{action:'backup'}},
  {as:'owner',now:'2026-11-03T02:00:00.000Z',body:{action:'drill',id:'$3.id'}},
  {as:'owner',now:'2026-11-03T03:00:00.000Z',body:{action:'backup'}},
  {as:'owner',now:'2026-11-03T04:00:00.000Z',body:{action:'backup'}},
  {as:'owner',now:'2026-11-03T05:00:00.000Z',body:{action:'drill',id:'$3.id'}},
  {as:'owner',now:'2026-11-03T06:00:00.000Z',body:{action:'drill',id:'$6.id'}},
  {as:'staff',now:'2026-11-03T07:00:00.000Z',query:{query:'backups'}},
  {as:'staff',now:'2026-11-03T08:00:00.000Z',query:{query:'health'}},
  {public:true,now:'2026-11-03T08:00:00.000Z',query:{query:'status'}},
  {as:'staff',now:'2026-11-05T08:00:00.000Z',query:{query:'health'}},
 ];
 const {node,php}=await parity('operations',steps,['UPDATE ops_drills SET ok=1','SELECT backup_id IS NOT NULL b,ok FROM ops_drills ORDER BY at'],f.opts);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[0].body.status,'fail','no backup yet');assert.deepEqual(node[1].body,{status:'fail'},'monitors get only the status');
 assert.equal(node[4].body.ok,true);assert.equal(node[4].body.integrity,'ok');assert.deepEqual(node[6].body.removed,1,'retention keeps two copies');
 assert.equal(node[7].body.ok,false);assert.equal(node[7].body.problem,'The backup file is missing.');assert.equal(node[8].body.ok,true);
 assert.equal(node[10].body.status,'ok');assert.equal(node[12].body.checks.find(c=>c.name==='backup').status,'fail','a backup older than the maximum age fails');
 for(const dir of [f.node,f.php])assert.equal(readdirSync(join(dir,'backups')).length,2,'old copies are deleted from disk in both runtimes');
 assert.match(String(php[steps.length].sqlError),/append_only/);
});
