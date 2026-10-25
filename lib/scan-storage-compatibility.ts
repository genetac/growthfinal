import {env} from 'cloudflare:workers';
/** Bounded data-only repair. No runtime CREATE/ALTER. Legacy source evidence is
 * copied only when its columns actually exist; original records remain intact. */
export async function copyLegacyScanEvidence(workspaceId:string,businessId='') {
 const columns=await env.DB.prepare('PRAGMA table_info(scans)').all<{name:string}>();
 if(!columns.results.some(row=>row.name==='evidence_json'))return 0;
 const rows=await env.DB.prepare(`SELECT s.id,s.evidence_json,s.evidence_hash,s.baseline_scan_id,s.coverage_percent,s.confidence,s.revision FROM scans s JOIN businesses b ON b.id=s.business_id LEFT JOIN scan_evidence_records e ON e.id=s.id WHERE b.workspace_id=? AND (?='' OR b.id=?) AND e.id IS NULL ORDER BY s.created_at DESC LIMIT 100`).bind(workspaceId,businessId,businessId).all<{id:string;evidence_json:string;evidence_hash:string;baseline_scan_id:string;coverage_percent:number;confidence:string;revision:number}>();
 if(rows.results.length)await env.DB.batch(rows.results.map(row=>env.DB.prepare('INSERT OR IGNORE INTO scan_evidence_records(id,evidence_json,evidence_hash,baseline_scan_id,coverage_percent,confidence,revision) VALUES(?,?,?,?,?,?,?)').bind(row.id,row.evidence_json,row.evidence_hash,row.baseline_scan_id,row.coverage_percent,row.confidence,row.revision)));
 return rows.results.length;
}
