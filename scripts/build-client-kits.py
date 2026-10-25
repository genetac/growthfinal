#!/usr/bin/env python3
"""Build sanitized, reproducible reference kits from the pinned client releases.

Usage: python scripts/build-client-kits.py --archive-dir DIR --lockfile repaired/bun.lock
Original archives are never modified. No source-provided program is executed.
"""
import argparse, hashlib, io, json, pathlib, re, shutil, sqlite3, stat, tempfile, zipfile

ROOT=pathlib.Path(__file__).resolve().parents[1]
ADAPTERS=ROOT/'client-runtime-adapters'
RELEASE='1.12.0-rc.15'
SOURCES={
 'node-app':('almachaab-website-v1.12.0-rc.15.zip','d3897bdbcc40f4585bb6b263f8b5d64cddc0c72e9323c55c7b96cd676c67eccc','Node'),
 'getspace-php':('almachaab-getspace-upload-v1.12.0-rc.15.zip','06d68d53f787417ed708394012e793ae3cce513244641278aafa09aec8767d0b','Getspace'),
 'render-demo':('almachaab-demo-render-v1.12.0-rc.15.zip','3da63d6f448979cf0ecb4fdb67184ee91ad0f07f8392aea056616e98b07600f2','Render-Docker'),
}
PUBLIC_TABLES={'Category','MenuItem','Media','Article','Location','Reward'}
SETTING_KEYS={'site','hours','theme','content','pickup','loyalty','managed-content-v1','visual-cms-v1','owner-content-v1'}

def digest(data): return hashlib.sha256(data).hexdigest()

def sanitized_seed(raw):
    # Preserve schema plus explicitly allowed website content; never copy the source DB.
    with tempfile.TemporaryDirectory() as temp:
        source=pathlib.Path(temp)/'source.db';source.write_bytes(raw)
        original=sqlite3.connect(f'file:{source}?mode=ro',uri=True)
        output=sqlite3.connect(':memory:')
        schemas=original.execute("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").fetchall()
        for name,sql in schemas: output.execute(sql)
        for name in PUBLIC_TABLES:
            if name not in {row[0] for row in schemas}:continue
            rows=original.execute(f'SELECT * FROM "{name}"').fetchall()
            if rows:output.executemany(f'INSERT INTO "{name}" VALUES ({",".join("?" for _ in rows[0])})',rows)
        for key,value,date in original.execute('SELECT key,value,updatedAt FROM Setting'):
            if key not in SETTING_KEYS and not key.startswith('cms:page:') and not key.startswith('cms:article:'):continue
            obj=json.loads(value)
            if key.startswith('cms:') and isinstance(obj,dict): obj['actor']='reference-import';obj.pop('pending',None)
            output.execute('INSERT INTO Setting VALUES (?,?,?)',(key,json.dumps(obj,ensure_ascii=False,separators=(',',':')),date))
        for key,obj in [('orders',{'prefix':'AC','nextNumber':1000}),('rating',{'mode':'manual','score':0,'count':0,'placesApiKey':'','note':'Reference kit: verify a dated source before displaying a rating.'}),('email',{'enabled':False,'host':'','port':587,'secure':False,'user':'','pass':'','from':'','fromName':'','notifyEmail':''})]:
            output.execute("INSERT INTO Setting VALUES (?,?, '2026-10-22 00:00:00')",(key,json.dumps(obj,separators=(',',':'))))
        # Use DB defaults for all provider credentials; only public business economics survive.
        rows=original.execute('SELECT id,restaurantName,isOpen,currency,taxRate,deliveryFee FROM Settings').fetchall()
        for row in rows:output.execute("INSERT INTO Settings(id,restaurantName,isOpen,currency,taxRate,deliveryFee,updatedAt) VALUES (?,?,?,?,?,?, '2026-10-22 00:00:00')",row)
        for _,sql in original.execute("SELECT name,sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL"):output.execute(sql)
        output.commit()
        counts={name:output.execute(f'SELECT count(*) FROM "{name}"').fetchone()[0] for name,_ in schemas}
        assert all(counts.get(name,0)==0 for name in ['User','Account','Order','LoyaltyProfile','LoyaltyTransaction','RewardRedemption','PushSubscription'])
        assert output.execute("SELECT count(*) FROM Setting WHERE key='admin'").fetchone()[0]==0
        seed='\n'.join(output.iterdump())+'\n';original.close();output.close()
        return seed.encode(),counts

def source_files(path,expected):
    raw=path.read_bytes()
    if digest(raw)!=expected:raise ValueError('Source archive hash mismatch: '+path.name)
    archive=zipfile.ZipFile(io.BytesIO(raw));entries=archive.infolist()
    if len(entries)>6000 or sum(row.file_size for row in entries)>200_000_000:raise ValueError('Archive exceeds limits')
    result={};databases=[]
    for row in entries:
        name=row.filename;p=pathlib.PurePosixPath(name)
        if p.is_absolute() or '..' in p.parts or '\\' in name or stat.S_ISLNK(row.external_attr>>16) or row.flag_bits&1:raise ValueError('Unsafe archive member')
        if row.is_dir():continue
        relative=pathlib.PurePosixPath(*p.parts[1:]);name=str(relative)
        if name.endswith('custom.db'):databases.append(archive.read(row));continue
        # Config.php is a public application class; only the root config.php is private.
        if relative.name.startswith('.env') or name in ['almachaab-app/config.php','php/app/config.php','config.php'] or relative.suffix in ['.log','.db','.sqlite','.sqlite3'] or any(part in ['.git','node_modules','.next'] for part in relative.parts):continue
        # Exported robots.txt and Next's .txt route payloads are runtime assets.
        # Only omit human-readable root/docs instructions replaced by our kit guide.
        if relative.suffix.lower() in ['.md','.txt'] and relative.parts[0] not in ['public','public_html','src'] and '_next' not in relative.parts:continue
        result[name]=archive.read(row)
    if len(databases)!=1:raise ValueError('Expected exactly one source database')
    seed,counts=sanitized_seed(databases[0]);return result,seed,counts

def readme(target):
    common=f'''# Alma Chaab reference kit · {RELEASE} · Growth OS adapter 1

This is the supplied Alma Chaab website, menu, assets and latest admin UI. It is a
single-client reference implementation, not an automatically rebranded SaaS tenant.
Growth OS remains the research/planning application. This kit runs separately.
The source database is replaced by seed.sql with no users, orders, credentials or sessions.
Back up database, uploads and the original private key together. Never commit them.
Read KIT-MANIFEST.json for the pinned source and package provenance.

The latest editor includes remembered left/centre/right selected-block toolbar placement,
rich documents, Puck layouts, responsive element styles,
drag/resize selection controls and 360/390/412/430 px device previews. Site AI creates
reviewable drafts, requires a privately configured provider, and does not publish itself.
Owner-only settings and granular content/menu/publish/customer permissions remain enforced.

Known acceptance work: simultaneous order-number allocation, quantity/stock bounds,
duplicate concurrent payment callbacks, provider test accounts, backup restore and launch review.
Marketing email follow-up is disabled. Do not treat this package as production certification.
Do not run destructive db:reset/db:push commands on an existing client database.
'''
    if target=='node-app':return common+'''
## Local install (Windows PowerShell or any terminal)
1. Install Node 24 LTS. Open this extracted folder; package.json must be here.
2. Run `node scripts/runtime-setup.mjs --origin http://localhost:3000`.
   Choose a unique 12+ character password at the hidden prompt. The wizard creates
   .env.local and db/custom.db once and preserves them on repeat runs.
3. Run `node scripts/runtime-install.mjs` (network required; pinned Bun is installer-only).
4. Run `npm run build`, then `npm start`.
5. Open http://localhost:3000, /admin and /virtuve. Run `npm run runtime:check`.

On a server, use your approved HTTPS origin at setup. Deploy on a Node-capable host
with persistent SQLite and uploads. Keep the same APP_SECRET_KEY across restarts.
The process starts with Node, not Bun. Multi-instance use needs shared event/rate-limit infrastructure.
The repaired bun.lock matches this release; it does not make npm ci available.
Payments/social login/Google rating refresh are optional Node adapters requiring private setup/testing.
'''
    if target=='getspace-php':return common+'''
## Getspace / compatible PHP hosting
1. On your computer install Node 24 for the one-time setup wizard only. PHP hosting
   does not need Node. From the extracted kit run:
   `node scripts/runtime-setup.mjs --origin https://your-domain.example`
2. Choose a unique 12+ character owner password. This creates the private config.php,
   clean SQLite database and seed uploads. Standard paths remain portable after upload.
3. Upload public_html CONTENTS to the web root. Upload the almachaab-app folder
   NEXT TO public_html, outside the web root. Never place config/data inside public_html.
4. Enable PHP 8.2+ with PDO SQLite, sodium, OpenSSL, GD/WebP, cURL and mbstring;
   Apache rewrite/.htaccess and writable private data/uploads are required.
5. On the host run `php almachaab-app/cron.php check`. Verify /api/health, public pages,
   /admin and /virtuve. Inspect the private config path if hosting layout differs.

Do not overwrite an existing client's config, data or key with a fresh installation.
The visual CMS uses supported PHP routes; static exported routes need the supplied
publish/rebuild workflow configured separately. PHP payments/social login/automatic
Google rating refresh are disabled; kitchen updates use polling, not SSE.
'''
    return common+'''
## Render preview / portable Docker deployment
Render uses the PHP app in Docker, not the separate Node app.
1. Upload the extracted source to a private repository and create a Render Blueprint
   using render.yaml. Set CLIENT_OWNER_PASSWORD (12+ characters) when requested.
   APP_SECRET_KEY is generated once by Render; retain it for the lifetime of the data.
2. The free preview uses /tmp ephemeral data. It can sleep and lose all changes on
   restart/redeploy. It is noindex and intended for demonstrations, not client operations.
3. For durable operation select the paid persistent blueprint in render-persistent.yaml,
   confirm the plan yourself, and mount /var/lib/growthos-client. Backups are still required.
4. Verify /api/health, /admin and /virtuve. First startup initializes a unique owner;
   later starts preserve the password and data. A changed application key fails closed.

For a Docker VPS use docker compose: copy .env.example to .env, set your own long
APP_SECRET_KEY, unique CLIENT_OWNER_PASSWORD and SITE_URL, then `docker compose up --build -d`.
The named data volume persists SQLite and uploads. Put HTTPS/reverse proxy in front
before public use. The example defaults to localhost:10000 for local testing.

Railway and other Docker hosts can reuse this Dockerfile. Configure their PORT,
HTTPS SITE_URL, secrets and a runtime volume at CLIENT_DATA_DIR. Build-time files
do not replace a persistent runtime volume. Those platforms have not been deployed/tested here.
PHP capabilities and limitations are the same as the Getspace kit.

Official references:
https://render.com/docs/free
https://render.com/docs/docker
https://render.com/docs/disks
https://docs.railway.com/volumes
https://docs.docker.com/engine/storage/volumes/
'''

def build(args):
    destination=ROOT/'public/client-kits';destination.mkdir(parents=True,exist_ok=True)
    registry=[]
    for target,(filename,expected,label) in SOURCES.items():
        files,seed,counts=source_files(args.archive_dir/filename,expected)
        upstream=dict(files)
        if target=='node-app':
            files={k:v for k,v in files.items() if not k.startswith(('php/','deploy/'))}
            files['db/seed.sql']=seed;files['bun.lock']=args.lockfile.read_bytes()
            files['src/app/api/health/route.ts']=b"import {db} from '@/lib/db';\nexport const dynamic='force-dynamic';\nexport async function GET(){try{await db.$queryRaw`SELECT 1`;return Response.json({ok:true,version:'1.12.0-rc.15',runtime:'node'},{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({ok:false,error:'Database unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}}\n"
            package=json.loads(files['package.json']);package['scripts'].update({'dev':'next dev -p 3000','build':'node scripts/runtime-build.mjs','start':'node scripts/runtime-start.mjs','runtime:check':'node scripts/runtime-setup.mjs --check'})
            package['scripts'].pop('db:push',None);package['scripts'].pop('db:reset',None)
            files['package.json']=(json.dumps(package,indent=2)+'\n').encode()
            for name in ['runtime-setup.mjs','runtime-install.mjs','runtime-start.mjs','runtime-build.mjs']:files['scripts/'+name]=(ADAPTERS/name).read_bytes()
            # Canonical existing menu media is present in the PHP export.
            php,_,_=source_files(args.archive_dir/SOURCES['getspace-php'][0],SOURCES['getspace-php'][1])
            for k,v in php.items():
                if k.startswith('almachaab-app/data/uploads/'):files['seed-uploads/'+k.rsplit('/',1)[1]]=v
        else:
            files['almachaab-app/data/seed.sql']=seed
            for k in list(files):
                if k.startswith('almachaab-app/data/uploads/'):files['seed-uploads/'+k.rsplit('/',1)[1]]=files[k]
            files['scripts/runtime-setup.mjs']=(ADAPTERS/'runtime-setup.mjs').read_bytes()
            if target=='render-demo':
                files['Dockerfile']=(ADAPTERS/'Dockerfile.php').read_bytes()
                files['docker/entrypoint.sh']=(ADAPTERS/'container-entrypoint.sh').read_bytes()
                files['docker/container-init.php']=(ADAPTERS/'container-init.php').read_bytes()
                base='''services:
  - type: web
    name: alma-chaab-preview
    runtime: docker
    plan: free
    region: frankfurt
    healthCheckPath: /api/health
    envVars:
      - key: APP_SECRET_KEY
        generateValue: true
      - key: CLIENT_OWNER_PASSWORD
        sync: false
      - key: CLIENT_DATA_DIR
        value: /tmp/growthos-client
'''
                files['render.yaml']=base.encode()
                files['render-persistent.yaml']=base.replace('plan: free','plan: starter').replace('/tmp/growthos-client','/var/lib/growthos-client').replace('    envVars:','    disk:\n      name: client-data\n      mountPath: /var/lib/growthos-client\n      sizeGB: 1\n    envVars:').encode()
                files['compose.yaml']=b'''services:
  client:
    build: .
    ports: ["127.0.0.1:10000:10000"]
    environment:
      PORT: 10000
      CLIENT_DATA_DIR: /var/lib/growthos-client
      APP_SECRET_KEY: ${APP_SECRET_KEY:?Set APP_SECRET_KEY}
      CLIENT_OWNER_PASSWORD: ${CLIENT_OWNER_PASSWORD:?Set CLIENT_OWNER_PASSWORD}
      SITE_URL: ${SITE_URL:-http://localhost:10000}
    volumes:
      - client-data:/var/lib/growthos-client
    restart: unless-stopped
volumes:
  client-data:
'''
                files['.env.example']=b'APP_SECRET_KEY=\nCLIENT_OWNER_PASSWORD=\nSITE_URL=http://localhost:10000\n'
                files['.dockerignore']=b'.git\n.env\n.env.local\n**/custom.db*\n**/config.php\nnode_modules\n'
        files['.gitignore']=b'.env\n.env.local\n**/custom.db*\n**/config.php\nnode_modules\n.next\nuploads/\nalmachaab-app/data/uploads/\n'
        preserved={name:digest(value) for name,value in upstream.items() if name in files and files[name]==value}
        overrides=sorted(name for name,value in upstream.items() if name in files and files[name]!=value)
        checksums={'schemaVersion':1,'sourceRelease':RELEASE,'sourceArchive':filename,'sourceSha256':expected,'preservedFiles':dict(sorted(preserved.items())),'adapterOverrides':overrides}
        files['SOURCE-CHECKSUMS.json']=(json.dumps(checksums,indent=2)+'\n').encode()
        manifest={'schemaVersion':1,'target':target,'sourceRelease':RELEASE,'adapterVersion':1,'sourceArchive':filename,'sourceSha256':expected,'sourceChecksums':'SOURCE-CHECKSUMS.json','preservedSourceFiles':len(preserved),'adapterOverrides':overrides,'referenceBusiness':'Alma Chaab','sanitized':True,'seedCounts':counts,'databaseIncluded':False,'providerCredentialsIncluded':False,'runtime': 'node' if target=='node-app' else 'php','containerExecutionVerified':False,'clientProvisioning':'Reference kit; business replacement and acceptance remain explicit.'}
        files['KIT-MANIFEST.json']=(json.dumps(manifest,indent=2)+'\n').encode()
        files['README-GROWTH-OS.md']=readme(target).encode()
        output=destination/f'Alma-Chaab-{label}-v{RELEASE}-growth1.zip'
        with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
            for name,value in sorted(files.items()):
                entry=zipfile.ZipInfo(name,date_time=(2026,10,23,0,0,0));entry.compress_type=zipfile.ZIP_DEFLATED
                entry.external_attr=(0o100755 if name.endswith('.sh') else 0o100644)<<16
                archive.writestr(entry,value)
        registry.append({**manifest,'file':output.name,'bytes':output.stat().st_size,'sha256':digest(output.read_bytes()),'entries':len(files)})
        print(json.dumps({'target':target,'file':output.name,'entries':len(files),'bytes':output.stat().st_size}))
    (destination/'registry.json').write_text(json.dumps({'schemaVersion':1,'release':RELEASE,'packages':registry},indent=2)+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--archive-dir',type=pathlib.Path,required=True);parser.add_argument('--lockfile',type=pathlib.Path,required=True)
    build(parser.parse_args())
