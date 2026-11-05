import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {OperationsStore} from '../../../client-runtime-adapters/modules/operations/store.ts';

test('PHP operations refuses staff backups, bad settings and unknown drills, and fails a drill on a tampered copy, as Node does',async t=>{
 const n=mkdtempSync(join(tmpdir(),'ops-node-')),p=mkdtempSync(join(tmpdir(),'ops-php-'));t.after(()=>{rmSync(n,{recursive:true,force:true});rmSync(p,{recursive:true,force:true});});
 const opts={create:(db,tenant)=>new OperationsStore(db,tenant,{dbFile:join(n,'engagement.db'),backupDir:join(n,'backups')}),env:{ENGAGEMENT_DB:join(p,'engagement.db'),GROWTH_BACKUP_DIR:join(p,'backups')},mask:['file','bytes','sha256']};
 const steps=[
  {as:'staff',body:{action:'backup'}},
  {as:'owner',body:{action:'backup',where:'/tmp'}},
  {as:'owner',body:{action:'configure',keep:0,maxAgeHours:24}},
  {as:'owner',body:{action:'configure',keep:3,maxAgeHours:24*14+1}},
  {as:'owner',body:{action:'configure',keep:'3',maxAgeHours:24}},
  {as:'staff',body:{action:'configure',keep:3,maxAgeHours:24}},
  {as:'owner',body:{action:'drill',id:'missing'}},
  {as:'staff',body:{action:'drill',id:'missing'}},
  {as:'anon',query:{query:'health'}},
  {public:true,body:{action:'backup'}},
 ];
 const {node,php}=await parity('operations',steps,[],opts);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,400,403,404,403,401,400]);
 // A tampered manifest in both runtimes: the recorded hash no longer matches the file, so the drill fails and says why.
 const tamper=[{as:'owner',body:{action:'backup'}},{exec:"UPDATE ops_backups SET sha256='0000'"},{as:'owner',body:{action:'drill',id:'$0.id'}},{as:'staff',query:{query:'backups'}}];
 const t2=await parity('operations',tamper,[],opts);assert.equal(firstDifference(t2.node,t2.php),null);
 assert.equal(t2.node[2].body.ok,false);assert.match(t2.node[2].body.problem,/does not match its recorded hash/);assert.equal(t2.node[3].body.backups[0].lastDrill.ok,false);
});
