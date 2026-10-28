#!/usr/bin/env python3
"""Verify release hashes, sanitized seeds and repeatable first-install setup."""
import hashlib,json,os,pathlib,secrets,sqlite3,subprocess,tempfile,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
def verify():
    registry=json.loads((ROOT/'public/client-kits/registry.json').read_text());results=[]
    for entry in registry['packages']:
        path=ROOT/'public/client-kits'/entry['file'];raw=path.read_bytes()
        assert hashlib.sha256(raw).hexdigest()==entry['sha256'],'Package hash mismatch'
        with zipfile.ZipFile(path) as archive,tempfile.TemporaryDirectory(prefix='growth-client-kit-') as temp:
            names=archive.namelist();php=entry['runtime']=='php'
            assert not any(n.endswith(('.db','.sqlite','.sqlite3')) or n in ['.env','.env.local','almachaab-app/config.php'] for n in names),'Private runtime data in kit'
            assert ('almachaab-app/src/Config.php' in names) if php else ('src/lib/auth.ts' in names),'Required source omitted'
            manifest=json.loads(archive.read('KIT-MANIFEST.json'));assert manifest['sourceSha256']==entry['sourceSha256']
            assert manifest['sourceRelease']==registry['release'] and registry['release'] in entry['file'],'Stale package version'
            checksums=json.loads(archive.read('SOURCE-CHECKSUMS.json'))
            assert checksums['sourceSha256']==entry['sourceSha256'] and checksums['sourceRelease']==registry['release']
            assert len(checksums['preservedFiles'])==entry['preservedSourceFiles']>0
            for name,expected in checksums['preservedFiles'].items():assert hashlib.sha256(archive.read(name)).hexdigest()==expected,'Imported source changed: '+name
            for name,expected in checksums.get('integrityOverlaySha256',{}).items():assert hashlib.sha256(archive.read(name)).hexdigest()==expected,'Integrity overlay changed: '+name
            if php:
                assert registry['release'] in archive.read('almachaab-app/bootstrap.php').decode()
                for name in ['public_html/robots.txt','public_html/__next._full.txt','public_html/admin/__next._full.txt']:
                    # Present either as the base kit's page or as the page rebuilt from the Node source (php-member-pages).
                    assert (name in checksums['preservedFiles'] or name in checksums.get('integrityOverlaySha256',{})) and archive.read(name),'Static route or crawl asset omitted'
                assert 'public_html/api/index.php' in names and 'public_html/.htaccess' in names,'PHP API front controller omitted'
                assert not any('__nera' in n for n in names),'Build placeholder pages shipped'
            else:
                assert json.loads(archive.read('package.json'))['version']==registry['release']
                assert registry['release'] in archive.read('src/app/api/health/route.ts').decode()
            seed=archive.read('almachaab-app/data/seed.sql' if php else 'db/seed.sql').decode()
            db=sqlite3.connect(':memory:');db.executescript(seed)
            for table in ['User','Account','Order','PushSubscription','LoyaltyProfile','LoyaltyTransaction','RewardRedemption']:assert db.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]==0
            assert db.execute("SELECT count(*) FROM Setting WHERE key IN ('admin','ai','staff','vapid')").fetchone()[0]==0
            assert not json.loads(db.execute("SELECT value FROM Setting WHERE key='email'").fetchone()[0])['enabled']
            settings=db.execute('SELECT stripeSecretKey,paypalSecret,googleClientSecret,facebookClientSecret,telegramBotToken,turnstileSecretKey FROM Settings').fetchone();assert all(not value for value in settings)
            assert db.execute('SELECT count(*) FROM MenuItem').fetchone()[0]==37
            root=pathlib.Path(temp);archive.extractall(root)
            env=os.environ.copy()
            for key in ['CLIENT_OWNER_PASSWORD','ALMA_OWNER_PASSWORD','APP_SECRET_KEY','UPLOAD_DIR','CLIENT_DATA_DIR','DATABASE_URL','SITE_URL','NEXTAUTH_URL']:env.pop(key,None)
            args=['node','scripts/runtime-setup.mjs','--origin','https://client-test.example']
            missing=subprocess.run(args,cwd=root,env=env,capture_output=True,text=True)
            assert missing.returncode==1 and not (root/'.env.local').exists(),'Missing password must not leave a partial install'
            password=secrets.token_urlsafe(24);env['CLIENT_OWNER_PASSWORD']=password
            first=subprocess.run(args,cwd=root,env=env,capture_output=True,text=True);assert first.returncode==0,first.stderr
            assert password not in first.stdout+first.stderr
            data=root/('almachaab-app/data/custom.db' if php else 'db/custom.db');live=sqlite3.connect(data)
            admin=live.execute("SELECT value FROM Setting WHERE key='admin'").fetchone()[0]
            secret=(root/'.env.local').read_text();assert 'APP_SECRET_KEY=' in secret and password not in secret
            env.pop('CLIENT_OWNER_PASSWORD');second=subprocess.run(args,cwd=root,env=env,capture_output=True,text=True)
            assert second.returncode==0,second.stderr
            assert live.execute("SELECT value FROM Setting WHERE key='admin'").fetchone()[0]==admin,'Repeat setup reset the owner'
            assert (root/'.env.local').read_text()==secret,'Repeat setup rotated the key'
            wrong=env.copy();wrong['APP_SECRET_KEY']=secrets.token_hex(32)
            refused=subprocess.run(args,cwd=root,env=wrong,capture_output=True,text=True)
            assert refused.returncode==1 and 'Application key differs' in refused.stderr,'A mismatched key must fail closed'
            assert len([p for p in (root/('almachaab-app/data/uploads' if php else 'uploads')).iterdir() if p.is_file()])==37,'Seed media missing'
            if php:assert "__DIR__.'/data/custom.db'" in (root/'almachaab-app/config.php').read_text(),'PHP paths must survive upload to the server'
            live.close();db.close()
            results.append({'target':entry['target'],'sourceRelease':registry['release'],'archiveHash':'PASS','importedSourceIntegrity':'PASS','preservedSourceFiles':len(checksums['preservedFiles']),'privateDataExcluded':'PASS','seed':'PASS','firstInstall':'PASS','repeatPreservesOwnerAndKey':'PASS','sourceClassesPreserved':'PASS'})
    print(json.dumps({'status':'PASS','packages':results},indent=2))
if __name__=='__main__':verify()
