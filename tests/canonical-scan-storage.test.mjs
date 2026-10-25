import './helpers/alias-loader.mjs';import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';
import {createD1Shim} from './helpers/d1-shim.mjs';import {configureTestDb} from './helpers/stub-db.mjs';
const {copyLegacyScanEvidence}=await import('../lib/scan-storage-compatibility.ts');
for(const legacy of [false,true])test(`${legacy?'legacy':'fresh'}: canonical scan projection preserves core rows and source evidence`,async()=>{
 const shim=createD1Shim();for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')&&!x.startsWith('0074_')).sort())shim.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
 if(legacy)for(const [column,definition] of [['evidence_json',"text NOT NULL DEFAULT '{}'"],['evidence_hash',"text NOT NULL DEFAULT ''"],['baseline_scan_id',"text NOT NULL DEFAULT ''"],['coverage_percent','integer NOT NULL DEFAULT 0'],['confidence',"text NOT NULL DEFAULT 'low'"],['revision','integer NOT NULL DEFAULT 1']])shim.exec(`ALTER TABLE scans ADD COLUMN ${column} ${definition}`);
 const at=new Date().toISOString();shim.sqlite.prepare("INSERT INTO businesses(id,workspace_id,name,category,city,country,primary_goal,created_at,updated_at) VALUES('business','workspace','Synthetic','restaurant','Vilnius','LT','enquiries',?,?)").run(at,at);
 shim.sqlite.prepare("INSERT INTO scans(id,business_id,status,evidence_state,source,summary,visibility_score,website_score,local_score,authority_score,created_at) VALUES('scan','business','complete','observed','fixture','fixture',0,0,0,0,?)").run(at);
 if(legacy)shim.sqlite.prepare("UPDATE scans SET evidence_json=?,evidence_hash='original-hash',coverage_percent=80 WHERE id='scan'").run('{"original":true}');
 shim.exec(readFileSync(new URL('../drizzle/0074_canonical_scan_projection.sql',import.meta.url),'utf8'));configureTestDb(shim);
 await copyLegacyScanEvidence('foreign');assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scan_evidence_records').get().n,0);
 await copyLegacyScanEvidence('workspace');const value=shim.sqlite.prepare('SELECT * FROM canonical_scan_snapshots').get();assert.equal(value.id,'scan');assert.equal(value.evidence_json,legacy?'{"original":true}':'{}');
 shim.sqlite.prepare("UPDATE canonical_scan_snapshots SET evidence_hash='new-hash',coverage_percent=100 WHERE id='scan'").run();assert.equal(shim.sqlite.prepare("SELECT evidence_hash FROM scan_evidence_records WHERE id='scan'").get().evidence_hash,'new-hash');assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans').get().n,1);
 shim.sqlite.prepare("DELETE FROM canonical_scan_snapshots WHERE id='scan'").run();assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans').get().n,0);assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scan_evidence_records').get().n,0);shim.sqlite.close();
});
