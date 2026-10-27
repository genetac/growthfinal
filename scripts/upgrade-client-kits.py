#!/usr/bin/env python3
"""Apply tracked overlays to the pinned sanitized rc.15 kits.
Never replaces the original import or rewrites its source provenance.
Adapter versions are per runtime: Node is built first (adapter 4: loyalty and
CRM for any business type); PHP/Render stay on adapter 3 until ported."""
import hashlib,json,pathlib,zipfile,re
ROOT=pathlib.Path(__file__).resolve().parents[1]
def digest(raw):return hashlib.sha256(raw).hexdigest()
ADAPTER={'node':4,'php':3}
NODE4=b'\n\nAdapter 4 (Node): loyalty and customer CRM for any business type. Choose a business type in /admin (restaurant, beauty, fitness, retail, services, trades, health, accommodation, education, events, non-profit, general); customers earn from purchases, bookings, visits, completed jobs, memberships and referrals. Staff record non-order activity under Klientai; a reference makes it idempotent. Segments (new/returning/regular/at risk/lapsed) and win-back thresholds follow the business type. The CustomerActivity table is created on first use; existing restaurant settings keep their earning rates. Marketing e-mail stays disabled until a consent/unsubscribe flow exists.\n'
def build():
 registry_path=ROOT/'public/client-kits/registry.json';registry=json.loads(registry_path.read_text())
 for row in registry['packages']:
  # Kits on an older adapter (not being developed) are kept byte-for-byte; the newest adapter is always rebuilt from its overlays.
  if ADAPTER[row['runtime']]<max(ADAPTER.values()) and row.get('adapterVersion')==ADAPTER[row['runtime']] and (ROOT/'public/client-kits'/row['file']).exists():continue
  base=ROOT/'public/client-kits'/re.sub(r'-growth[0-9]+\.zip$', '-growth1.zip', row['file']);raw=base.read_bytes();assert digest(raw)==row.get('baseKitSha256',row['sha256'])
  with zipfile.ZipFile(base) as source:files={name:source.read(name) for name in source.namelist()}
  overlay=ROOT/'client-runtime-adapters/overlays'/row['runtime'];changed={}
  for path in sorted(overlay.rglob('*')):
   if path.is_file():name=path.relative_to(overlay).as_posix();files[name]=path.read_bytes();changed[name]=digest(files[name])
  # One readable review surface is shared by both runtimes.
  prefix='public/' if row['runtime']=='node' else 'public_html/'
  for path in sorted((ROOT/'client-runtime-adapters/shared').glob('*')):
   if path.is_file():name=prefix+path.name;files[name]=path.read_bytes();changed[name]=digest(files[name])
  if row['runtime']=='php':
   name='public_html/admin.html';assert name in files
   files[name]=files[name].replace(b'</body>',b'<script src="/growth-delivery-launcher.js" defer></script></body>');changed[name]=digest(files[name])
  if row['runtime']=='node':
   files.pop('bun.lock',None)
  checks=json.loads(files['SOURCE-CHECKSUMS.json']);checks['preservedFiles']={name:hash for name,hash in checks['preservedFiles'].items() if name not in changed and name in files}
  checks['adapterOverrides']=sorted((set(checks['adapterOverrides'])|set(changed))&set(files));checks['integrityOverlaySha256']=changed;checks['removedAdapterFiles']=['bun.lock'] if row['runtime']=='node' else []
  files['SOURCE-CHECKSUMS.json']=(json.dumps(checks,indent=2)+'\n').encode()
  manifest=json.loads(files['KIT-MANIFEST.json']);version=ADAPTER[row['runtime']];manifest.update(adapterVersion=version,baseKitSha256=digest(raw),preservedSourceFiles=len(checks['preservedFiles']),adapterOverrides=checks['adapterOverrides'],integrityOverlaySha256=changed,removedAdapterFiles=checks['removedAdapterFiles'])
  files['KIT-MANIFEST.json']=(json.dumps(manifest,indent=2)+'\n').encode()
  files['README-GROWTH-OS.md']=files['README-GROWTH-OS.md'].replace(b' (network required; pinned Bun is installer-only)',b' (network required; installs the committed npm lock)').replace(b'The repaired bun.lock matches this release; it does not make npm ci available.',b'This adapter ships package-lock.json. npm ci is supported from the extracted Node client folder.')
  files['README-GROWTH-OS.md']+=b'\nIntegrity adapter 3: recipient-specific delivery receipts, bounded retries, explicit unknown-send review, private quarantine, and a common /delivery-review.html admin surface. Node installation uses the committed npm lock; Bun is not required. Configuration waits do not consume attempts. Schedule outbox draining on your host. Provider acceptance does not prove inbox delivery. Native PHP hosting, live SMTP/push, Windows and container execution remain separate acceptance gates.\n\nNode operators: run npm run outbox:drain from the full installed client folder; schedule it every minute using the same private environment and original encryption key. PHP operators: schedule php almachaab-app/cron.php outbox every minute. The browser review page does not run a scheduler while closed. For PHP CLI review, use php almachaab-app/cron.php outbox-resolve KEY acknowledge NOTE EFFECT_ID. Historical receipt-free sends allow acknowledgement only.\n\nPreserved integrity adapter 2: transactional numbering, aggregated inventory checks, conditional stock reservation, atomic loyalty and durable notification outbox. Review uncertain external sends before replay. Single-client SQLite deployment; schedule outbox draining and unpaid reservation expiry. Providers and Docker execution require separate certification.\n'
  if version>=4:files['README-GROWTH-OS.md']+=NODE4
  output=base.with_name(base.name.replace('-growth1.zip',f'-growth{version}.zip'))
  with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
   for name,content in sorted(files.items()):
    item=zipfile.ZipInfo(name,(2026,10,24,0,0,0));item.compress_type=zipfile.ZIP_DEFLATED;item.external_attr=(0o100755 if name.endswith('.sh') else 0o100644)<<16;z.writestr(item,content)
  row.update(manifest,file=output.name,sha256=digest(output.read_bytes()),bytes=output.stat().st_size,entries=len(files))
 registry_path.write_text(json.dumps(registry,indent=2)+'\n');print(json.dumps({'status':'BUILT','adapterVersion':ADAPTER,'packages':[x['file'] for x in registry['packages']]}))
if __name__=='__main__':build()
