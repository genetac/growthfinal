import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { SCOUT_PROVENANCE_FILE, buildScoutSourceProvenance } from './scout-source-contract.mjs';

const root=process.cwd(), args=process.argv.slice(2), kindIndex=args.indexOf('--kind'), kind=kindIndex>=0?args[kindIndex+1]:'unified';
const archiveArg=args.find((v,i)=>v!=='--kind'&&i!==kindIndex+1);
if(!archiveArg||!['unified','scout'].includes(kind)) throw new Error('Usage: validate-release-archive.mjs --kind unified|scout <archive.zip>');
const archive=resolve(root,archiveArg); if(!existsSync(archive)) throw new Error(`Release archive not found: ${archive}`);
const config=JSON.parse(readFileSync(resolve(root,'product.config.json'),'utf8'));
const expectedRoot=kind==='scout'?`Growth-OS-Scout-v${config.scoutVersion}`:`Growth-OS-Unified-v${config.unifiedVersion}`;
// Windows ships bsdtar but no unzip: map -tqq/-Z1 to a listing and -p to extract-to-stdout.
const hasUnzip=!spawnSync('unzip',['-v'],{encoding:'utf8'}).error;
const tarBin=process.platform==='win32'?resolve(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'):'tar';
function unzip(params,label,encoding='utf8'){const [flag,...rest]=params;const r=hasUnzip?spawnSync('unzip',params,{encoding,maxBuffer:64*1024*1024}):spawnSync(tarBin,flag==='-p'?['-x','-O','-f',...rest]:['-t','-f',...rest],{encoding,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw new Error(`${label} failed: ${String(r.stderr||r.error?.message||'').trim()}`);return encoding===null?r.stdout:String(r.stdout||'');}
unzip(['-tqq',archive],'ZIP integrity'); const entries=unzip(['-Z1',archive],'ZIP listing').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
if(!entries.length)throw new Error('Archive is empty.'); if(entries.some(e=>e.startsWith('/')||e.includes('\\')||e.split('/').includes('..')))throw new Error('Unsafe archive path.');
const roots=new Set(entries.map(e=>e.split('/')[0])); if(roots.size!==1||!roots.has(expectedRoot))throw new Error(`Expected one archive root ${expectedRoot}.`);
const prefix=`${expectedRoot}/`, has=(p)=>entries.includes(prefix+p), requireEntry=(p)=>{if(!has(p))throw new Error(`Required release file missing: ${p}`);};
const read=(p,enc='utf8')=>unzip(['-p',archive,prefix+p],`read ${p}`,enc);
const banned=/(^|\/)(node_modules|\.git|\.dev\.vars(?:\.[^/]*)?|\.env\.local|pids|\.growth-os-browser-profile|\.growth-os-collector-profile|\.agents|\.codex|\.aws|\.growth-os-certification|\.growth-os-backups|\.growth-os-drills|\.growth-os-first-deploy-secrets\.(env|json))(\/|$)/;
if(entries.some(e=>e.startsWith(prefix+'artifacts/'))) throw new Error('Local verification artifacts must not be distributed.');
if(has('Summarylive.md')) throw new Error('The operator live findings summary must not be distributed.');
const bad=entries.find(e=>banned.test(e)); if(bad)throw new Error(`Private/generated file packaged: ${bad}`); const registry=JSON.parse(readFileSync(resolve(root,'public/client-kits/registry.json'),'utf8'));
const allowedKits=new Map();for(const row of registry.packages||[]){allowedKits.set('public/client-kits/'+row.file,row.sha256);allowedKits.set('public/client-kits/'+row.file.replace(/-growth[0-9]+\.zip$/,'-growth1.zip'),row.baseKitSha256||row.sha256);}
for(const entry of entries.filter(e=>e.toLowerCase().endsWith('.zip'))){const path=entry.slice(prefix.length),expected=kind==='unified'?allowedKits.get(path):null;if(!expected)throw new Error('Unapproved nested ZIP packaged: '+path);if(createHash('sha256').update(read(path,null)).digest('hex')!==expected)throw new Error('Pinned client ZIP integrity mismatch: '+path);}
if(entries.some(e=>/\.bak_[^/]+$/i.test(e))) throw new Error('Backup source file packaged.');
if(entries.some(e=>e.startsWith(prefix+'chrome-extension/')))throw new Error('Duplicate chrome-extension/ tree returned.');
if(entries.some(e=>e.startsWith(prefix+'growth-os-core/apps/extension/')))throw new Error('Duplicate growth-os-core/apps/extension/ tree returned.');

const runtimeSafety=JSON.parse(readFileSync(resolve(root,'release-safety-manifest-v9584.json'),'utf8'));
const extensionRequired=['manifest.json','product.config.json','release-safety-manifest-v9584.json','runtime-file-checksums-v9660.sha256',SCOUT_PROVENANCE_FILE,'sidepanel.html','dossier.html','artifact-view.html','lead-desk.html',...(runtimeSafety.requiredRuntimeFiles||[])];
for(const p of [...new Set(extensionRequired)]) requireEntry(p);
const manifest=JSON.parse(read('manifest.json')); if(manifest.manifest_version!==3||!manifest.key)throw new Error('Root manifest must be stable Manifest V3.'); if(!(manifest.permissions||[]).includes('notifications'))throw new Error('Phone-complete Scout must declare notifications permission for optional scan completion alerts.');
if(manifest.version!==config.extensionRuntimeVersion)throw new Error('Scout runtime version is not aligned with product.config.json.');
const packagedConfig=JSON.parse(read('product.config.json')); if(packagedConfig.unifiedVersion!==config.unifiedVersion||packagedConfig.scoutVersion!==config.scoutVersion)throw new Error('Packaged product config is not aligned.');
const packagedProvenance=JSON.parse(read(SCOUT_PROVENANCE_FILE)); const currentProvenance=buildScoutSourceProvenance(root); if(packagedProvenance.source!=='unified-root')throw new Error('Scout provenance does not identify the unified root as its only source.'); if(packagedProvenance.sourceFingerprint!==currentProvenance.sourceFingerprint)throw new Error('Scout source fingerprint does not match the canonical unified root.'); for(const key of ['unifiedVersion','scoutVersion','extensionRuntimeVersion','hotfixLabel','fileCount']) if(packagedProvenance[key]!==currentProvenance[key])throw new Error(`Scout provenance mismatch: ${key}`);
for(const item of packagedProvenance.files||[]){requireEntry(item.path); if(!['manifest.json','product.config.json'].includes(item.path)){const actual=createHash('sha256').update(read(item.path,null)).digest('hex'); if(actual!==item.sha256)throw new Error(`Packaged Scout source drift detected: ${item.path}`);}}
const externalMatches=manifest.externally_connectable?.matches||[]; if(!externalMatches.includes('http://localhost/*')||!externalMatches.includes('http://127.0.0.1/*'))throw new Error('Local Growth OS bridge origins are missing.'); if(packagedConfig.hostedOrigin&&!externalMatches.includes(`${packagedConfig.hostedOrigin}/*`))throw new Error('Configured hosted origin is not present in externally_connectable.');
const checksums=read(runtimeSafety.checksumsFile||'runtime-file-checksums-v9660.sha256').split(/\r?\n/).map(x=>x.trim()).filter(Boolean); const map=new Map(); for(const line of checksums){const m=line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);if(!m)throw new Error(`Invalid checksum line: ${line}`);map.set(m[2],m[1].toLowerCase());}
for(const file of runtimeSafety.requiredRuntimeFiles||[]){const wanted=map.get(file); if(!wanted)throw new Error(`No checksum for ${file}`); const actual=createHash('sha256').update(read(file,null)).digest('hex'); if(actual!==wanted)throw new Error(`Checksum mismatch: ${file}`);}

if(kind==='scout'){
  const forbiddenPrefixes=['app/','lib/','worker/','scripts/','tests/','drizzle/','supabase/','growth-os-core/','.github/','companion/'];
  const forbidden=entries.find(e=>forbiddenPrefixes.some(p=>e.startsWith(prefix+p))); if(forbidden)throw new Error(`Server/development file present in Scout store artifact: ${forbidden}`);
  console.log(`Validated Growth OS Scout ${config.scoutVersion}: extension-only artifact generated from canonical unified fingerprint ${packagedProvenance.sourceFingerprint}.`);
  process.exit(0);
}

if(entries.some(e=>e.startsWith(prefix+'growth-os-core/apps/mobile-pwa/')))throw new Error('Retired v0.6 mobile PWA returned to the release.');
for(const p of [
  'package.json','package-lock.json','VERSION.txt','START-HERE.md','START_GROWTH_OS.bat','V1-CERTIFICATION-MATRIX.json','V1-MANUAL-CERTIFICATION.template.json',
  'app/','lib/','growth-os-core/','scripts/','.github/workflows/growth-os-v1-certification.yml','public/mobile.webmanifest','public/mobile-sw.js','public/offline-mobile.html',
  'scripts/bootstrap-cloudflare-account.mjs','scripts/deploy-cloudflare-first.mjs','scripts/product-release.mjs','scripts/generate-v1-certification-matrix.mjs','scripts/package-scout-release.mjs',
  'scripts/backup-d1-production.mjs','scripts/restore-d1-drill.mjs','scripts/certify-v1-source.mjs','scripts/release-fingerprint.mjs','scripts/stage-worker-candidate.mjs','scripts/smoke-worker-candidate.mjs',
  'scripts/production-launch-controller.mjs','scripts/apply-d1-migrations-production.mjs','scripts/certify-v1-live.mjs','scripts/finalize-v1-certification.mjs',
  'docs/current/RELEASE-NOTES.md','docs/current/VALIDATION.md'
]){ if(p.endsWith('/')){if(!entries.some(e=>e.startsWith(prefix+p)))throw new Error(`Required directory missing: ${p}`);} else requireEntry(p); }
const pkg=JSON.parse(read('package.json')); if(pkg.version!==config.unifiedVersion)throw new Error('Unified package version is not aligned.');
console.log(`Validated Growth OS Unified ${config.unifiedVersion}: one canonical root, Scout fingerprint ${packagedProvenance.sourceFingerprint}, full OS, no duplicate extension tree.`);
