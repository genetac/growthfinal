#!/usr/bin/env python3
"""Apply tracked integrity overlays to the pinned sanitized rc.15 kits.
Never replaces the original import or rewrites its source provenance."""
import hashlib,json,pathlib,zipfile,re,sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
ADAPTER=4 # adapter 4 = customer value engine (ledger, contacts, consent, retention) in both runtimes
def digest(raw):return hashlib.sha256(raw).hexdigest()
# --- Customer value engine (engagement/) -------------------------------------------------
ENGINE_DIR=ROOT/'engagement'
ENGINE_NODE_FILES=['packages/engagement-core/src/*.ts','adapters/sqlite/store.ts','adapters/sqlite/contacts.ts','adapters/sqlite/campaigns.ts','adapters/sqlite/tiers.ts','adapters/sqlite/referrals.ts','adapters/sqlite/manual.ts','adapters/sqlite/privacy.ts','adapters/sqlite/legacy-migration.ts','adapters/sqlite/schema-sql.ts']
ENGINE_PHP_SCHEMA='adapters/sqlite/schema.sql'
def _specifiers(source):
 """Relative imports lose their .ts extension: the kit's TypeScript and bundler do not use it."""
 return re.sub(r"((?:from|import)\s*\(?\s*['\"])(\.{1,2}/[^'\"]+?)\.ts(['\"])",r"\1\2\3",source)
def engine_version():
 return json.loads((ENGINE_DIR/'package.json').read_text())['version']
def engine_node_files():
 """{kit path: bytes} for the engine copy inside the Node kit, taken from engagement/."""
 out={}
 for pattern in ENGINE_NODE_FILES:
  for path in sorted(ENGINE_DIR.glob(pattern)):
   rel=path.relative_to(ENGINE_DIR).as_posix()
   header='/* eslint-disable */\n// Copied from growthfinal engagement/ %s by scripts/upgrade-client-kits.py. Edit engagement/, not this copy.\n'%engine_version()
   out['src/lib/engagement/'+rel]=(header+_specifiers(path.read_text())).encode()
 out['src/lib/kit-capabilities.json']=kit_capabilities('node')
 return out
def kit_capabilities(runtime):
 """The runtime's declared capabilities (client-runtime-adapters/kit-capabilities.json), for the coverage map."""
 caps=json.loads((ROOT/'client-runtime-adapters/kit-capabilities.json').read_text())
 return (json.dumps({'schemaVersion':1,'runtime':runtime,'capabilities':caps['runtimes'][runtime]},indent=2)+'\n').encode()
def engine_php_files():
 """{kit path: bytes} for the PHP kit: the store's schema, the golden vectors the port is replayed against and the kit's capabilities."""
 out={name:(ENGINE_DIR/rel).read_bytes() for rel,name in [(ENGINE_PHP_SCHEMA,'almachaab-app/src/Engagement/schema.sql'),('vectors/ledger-v1.json','local-test/vectors/ledger-v1.json'),('vectors/policy-v1.json','local-test/vectors/policy-v1.json')]}
 out['almachaab-app/src/Engagement/kit-capabilities.json']=kit_capabilities('php')
 return out
def engine_provenance():
 """Version plus one digest over every engine file shipped to a kit, so two kits can be compared."""
 files={**engine_node_files(),**engine_php_files()}
 return {'package':'growth-engagement','version':engine_version(),'source':'growthfinal engagement/','contentSha256':digest(''.join(k+digest(files[k]) for k in sorted(files)).encode())}
# --- PHP ready-made pages (plan D6, option B) -------------------------------------------
# The PHP kits serve the pages the Node source builds (scripts/build-php-member-pages.mjs). The export is tracked
# as one archive with a manifest; the builder swaps it in and refuses it when the Node source has moved on.
MEMBER_PAGES=ROOT/'client-runtime-adapters/php-member-pages'
def member_pages_source_digest():
 """Digest of what the export is built from: the base Node kit, the Node overlay (API routes excluded, PHP serves those) and the engine copy."""
 registry=json.loads((ROOT/'public/client-kits/registry.json').read_text())
 node=[row for row in registry['packages'] if row['runtime']=='node'][0]
 parts=['base:'+node.get('baseKitSha256',node['sha256'])]
 overlay=ROOT/'client-runtime-adapters/overlays/node'
 for path in sorted(overlay.rglob('*')):
  name=path.relative_to(overlay).as_posix()
  if path.is_file() and not name.startswith('src/app/api/'):parts.append(name+':'+digest(path.read_bytes()))
 for name,content in sorted(engine_node_files().items()):parts.append(name+':'+digest(content))
 return digest('\n'.join(parts).encode())
def member_pages():
 """{public_html path: bytes} from the tracked export, or None when there is none. A stale or altered export stops the build."""
 archive=MEMBER_PAGES/'public_html.zip'
 if not archive.exists():return None
 manifest=json.loads((MEMBER_PAGES/'manifest.json').read_text());raw=archive.read_bytes()
 assert digest(raw)==manifest['archiveSha256'],'php-member-pages/public_html.zip does not match its manifest'
 assert manifest['sourceSha256']==member_pages_source_digest(),'the PHP pages export is older than the Node source; rebuild it with node scripts/build-php-member-pages.mjs'
 with zipfile.ZipFile(archive) as z:return {'public_html/'+name:z.read(name) for name in z.namelist()}
def build():
 registry_path=ROOT/'public/client-kits/registry.json';registry=json.loads(registry_path.read_text())
 for row in registry['packages']:
  base=ROOT/'public/client-kits'/re.sub(r'-growth[0-9]+\.zip$', '-growth1.zip', row['file']);raw=base.read_bytes();assert digest(raw)==row.get('baseKitSha256',row['sha256'])
  with zipfile.ZipFile(base) as source:files={name:source.read(name) for name in source.namelist()}
  overlay=ROOT/'client-runtime-adapters/overlays'/row['runtime'];changed={}
  removed=[]
  if row['runtime']=='php':
   pages=member_pages()
   if pages is not None:
    # Replace the base kit's compiled pages; the PHP API (public_html/api/) and .htaccess stay the kit's own.
    for name in [n for n in files if n.startswith('public_html/') and not n.startswith('public_html/api/') and n!='public_html/.htaccess' and n not in pages]:files.pop(name);removed.append(name)
    for name,content in pages.items():files[name]=content;changed[name]=digest(content)
  for path in sorted(overlay.rglob('*')):
   if path.is_file():name=path.relative_to(overlay).as_posix();files[name]=path.read_bytes();changed[name]=digest(files[name])
  # The customer value engine from engagement/: source copy (Node), or its schema and golden vectors (PHP).
  for name,content in (engine_node_files() if row['runtime']=='node' else engine_php_files()).items():files[name]=content;changed[name]=digest(content)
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
  checks['adapterOverrides']=sorted((set(checks['adapterOverrides'])|set(changed))&set(files));checks['integrityOverlaySha256']=changed;checks['removedAdapterFiles']=['bun.lock'] if row['runtime']=='node' else sorted(removed)
  files['SOURCE-CHECKSUMS.json']=(json.dumps(checks,indent=2)+'\n').encode()
  manifest=json.loads(files['KIT-MANIFEST.json']);manifest.update(adapterVersion=ADAPTER,engine=engine_provenance(),baseKitSha256=digest(raw),preservedSourceFiles=len(checks['preservedFiles']),adapterOverrides=checks['adapterOverrides'],integrityOverlaySha256=changed,removedAdapterFiles=checks['removedAdapterFiles'])
  files['KIT-MANIFEST.json']=(json.dumps(manifest,indent=2)+'\n').encode()
  files['README-GROWTH-OS.md']=files['README-GROWTH-OS.md'].replace(b' (network required; pinned Bun is installer-only)',b' (network required; installs the committed npm lock)').replace(b'The repaired bun.lock matches this release; it does not make npm ci available.',b'This adapter ships package-lock.json. npm ci is supported from the extracted Node client folder.')
  files['README-GROWTH-OS.md']+=b'\nAdapter 4 adds the customer value engine: one ledger for points and stamps (no cash value, no transfers), canonical customer contacts, consent records, retention at 18/24 months, and signed program configuration. Alcohol and tobacco never earn. Schedule engagement-reconcile every 15 minutes and retention monthly (PHP: php almachaab-app/cron.php engagement-reconcile / retention; Node: POST /api/cron/engagement-reconcile and /api/cron/retention with the x-cron-secret header). Not yet verified on a real host: native PHP hosting, Prisma on the target machine, browser use of the admin pages. Operations (backup, restore check, ledger integrity check, data file for an access request): PHP php almachaab-app/cron.php backup / restore-check FILE / integrity; Node npm run backup / restore:check / integrity; see the provider\'s client operations guide. Back up config.php or .env.local (the application key) separately. The PHP kits\' ready-made pages are rebuilt from the Node source; the member page (tier, friend code, newsletter switch) was checked in Chromium on phone and desktop against php -S only.\n\nIntegrity adapter 3: recipient-specific delivery receipts, bounded retries, explicit unknown-send review, private quarantine, and a common /delivery-review.html admin surface. Node installation uses the committed npm lock; Bun is not required. Configuration waits do not consume attempts. Schedule outbox draining on your host. Provider acceptance does not prove inbox delivery. Native PHP hosting, live SMTP/push, Windows and container execution remain separate acceptance gates.\n\nNode operators: run npm run outbox:drain from the full installed client folder; schedule it every minute using the same private environment and original encryption key. PHP operators: schedule php almachaab-app/cron.php outbox every minute. The browser review page does not run a scheduler while closed. For PHP CLI review, use php almachaab-app/cron.php outbox-resolve KEY acknowledge NOTE EFFECT_ID. Historical receipt-free sends allow acknowledgement only.\n\nPreserved integrity adapter 2: transactional numbering, aggregated inventory checks, conditional stock reservation, atomic loyalty and durable notification outbox. Review uncertain external sends before replay. Single-client SQLite deployment; schedule outbox draining and unpaid reservation expiry. Providers and Docker execution require separate certification.\n'
  output=base.with_name(base.name.replace('-growth1.zip','-growth%d.zip'%ADAPTER))
  with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
   for name,content in sorted(files.items()):
    item=zipfile.ZipInfo(name,(2026,10,24,0,0,0));item.compress_type=zipfile.ZIP_DEFLATED;item.external_attr=(0o100755 if name.endswith('.sh') else 0o100644)<<16;z.writestr(item,content)
  row.update(manifest,file=output.name,sha256=digest(output.read_bytes()),bytes=output.stat().st_size,entries=len(files))
 registry_path.write_text(json.dumps(registry,indent=2)+'\n');print(json.dumps({'status':'BUILT','adapterVersion':ADAPTER,'packages':[x['file'] for x in registry['packages']]}))
if __name__=='__main__':
 if len(sys.argv)>3 and sys.argv[1]=='--embed-config':
  # Per-client kit: copy a signed engagement-config.json next to the kit's data. The kit verifies it with its own public key on first start.
  config=pathlib.Path(sys.argv[2]);target=pathlib.Path(sys.argv[3]);envelope=json.loads(config.read_text());assert envelope.get('alg')=='Ed25519' and envelope.get('payload',{}).get('kind')=='engagement-config','not a signed engagement configuration';target.mkdir(parents=True,exist_ok=True);(target/'engagement-config.json').write_bytes(config.read_bytes());print(json.dumps({'embedded':str(target/'engagement-config.json'),'sha256':digest(config.read_bytes()),'keyId':envelope['keyId']}))
 elif len(sys.argv)>1 and sys.argv[1]=='--member-pages-digest':
  print(json.dumps({'sha256':member_pages_source_digest()}))
 elif len(sys.argv)>2 and sys.argv[1]=='--emit-php-engine':
  target=pathlib.Path(sys.argv[2])
  for name,content in engine_php_files().items():
   dest=target/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(content)
  print(json.dumps(engine_provenance()))
 elif len(sys.argv)>2 and sys.argv[1]=='--emit-engine':
  target=pathlib.Path(sys.argv[2])
  for name,content in engine_node_files().items():
   dest=target/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(content)
  print(json.dumps(engine_provenance()))
 else:build()
