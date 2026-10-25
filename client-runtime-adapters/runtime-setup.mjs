#!/usr/bin/env node
// Shared first-install wizard for the imported Node and PHP reference kits.
import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,readdirSync,statSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,scryptSync,createCipheriv,createHash} from 'node:crypto';
import {emitKeypressEvents} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';
import {parseEnv} from 'node:util';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),php=existsSync(join(root,'almachaab-app','bootstrap.php'));
function option(name){const index=process.argv.indexOf(name);return index<0?'':String(process.argv[index+1]||'');}
function encrypt(value,key){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(key).digest(),iv),data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return 'enc:v1:'+ [iv,cipher.getAuthTag(),data].map(row=>row.toString('base64')).join(':');}
function copySeedImages(from,to){if(!existsSync(from))return;mkdirSync(to,{recursive:true});for(const file of readdirSync(from)){const path=join(from,file);if(statSync(path).isFile()&&!existsSync(join(to,file)))copyFileSync(path,join(to,file));}}
async function password(){
  const supplied=process.env.CLIENT_OWNER_PASSWORD||process.env.ALMA_OWNER_PASSWORD;if(supplied)return supplied;
  if(!process.stdin.isTTY)throw Error('Set CLIENT_OWNER_PASSWORD in your terminal for first setup. It must contain at least 12 characters.');
  process.stdout.write('Choose an owner password (12+ characters): ');emitKeypressEvents(process.stdin);process.stdin.setRawMode(true);process.stdin.resume();
  return new Promise((resolve,reject)=>{let value='';function finish(){process.stdin.off('keypress',onKey);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');}function onKey(str,key){if(key?.ctrl&&key.name==='c'){finish();reject(Error('Setup cancelled.'));}else if(key?.name==='return'){finish();resolve(value);}else if(key?.name==='backspace'){if(value){value=value.slice(0,-1);process.stdout.write('\b \b');}}else if(str&&!key?.ctrl&&!/[\r\n\0]/.test(str)){value+=str;process.stdout.write('•');}}process.stdin.on('keypress',onKey);});
}
try{
  if(Number(process.versions.node.split('.')[0])<24)throw Error('Use Node 24 or newer for this setup wizard.');
  const envFile=join(root,'.env.local');
  if(existsSync(envFile)){const saved=parseEnv(readFileSync(envFile,'utf8'));if(process.env.APP_SECRET_KEY&&saved.APP_SECRET_KEY&&process.env.APP_SECRET_KEY!==saved.APP_SECRET_KEY)throw Error('Application key differs from the existing private configuration. Restore the original key.');process.loadEnvFile(envFile);}
  const dataDir=resolve(option('--data-dir')||process.env.CLIENT_DATA_DIR||(php?join(root,'almachaab-app','data'):join(root,'db'))),dbFile=join(dataDir,'custom.db'),uploads=resolve(process.env.UPLOAD_DIR||(php?join(dataDir,'uploads'):join(root,'uploads')));
  const seed=join(root,php?'almachaab-app/data/seed.sql':'db/seed.sql'),configFile=join(root,'almachaab-app','config.php'),fresh=!existsSync(dbFile);
  if(process.argv.includes('--check')){console.log(JSON.stringify({mode:php?'php':'node',database:existsSync(dbFile),uploads:existsSync(uploads),privateConfiguration:php?existsSync(configFile):existsSync(envFile),next:php?'Upload public_html and the private almachaab-app separately.':'npm run build, then npm start'}));process.exit(0);}
  let origin=option('--origin')||process.env.SITE_URL||process.env.NEXTAUTH_URL||'http://localhost:3000';const url=new URL(origin);
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!['http:','https:'].includes(url.protocol)||url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Use an HTTPS origin, or local HTTP, without credentials or a path.');origin=url.origin;
  if(existsSync(envFile)&&option('--origin')&&process.env.SITE_URL&&origin!==new URL(process.env.SITE_URL).origin)throw Error('Existing site origin is preserved. Review the private configuration and rebuild explicitly to change domains.');
  if(existsSync(envFile)&&option('--data-dir')&&process.env.CLIENT_DATA_DIR&&dataDir!==resolve(process.env.CLIENT_DATA_DIR))throw Error('Existing data directory is preserved. Use an explicit backup/migration before changing it.');
  if(fresh&&php&&existsSync(configFile)&&!existsSync(envFile)&&!process.env.APP_SECRET_KEY)throw Error('Existing PHP configuration found. Restore its original key and database before initializing again.');
  if(!fresh&&!existsSync(envFile)&&!(php&&existsSync(configFile))&&!process.env.APP_SECRET_KEY)throw Error('Existing database found without its private configuration. Restore its original application key/configuration before continuing.');
  const key=process.env.APP_SECRET_KEY||(fresh?randomBytes(32).toString('hex'):'');if(key&&key.length<32)throw Error('APP_SECRET_KEY must be at least 32 characters.');
  const firstPassword=fresh?await password():'';
  if(fresh&&(firstPassword.length<12||/[\r\n\0]/.test(firstPassword)))throw Error('Choose an owner password of at least 12 characters without line breaks.');
  mkdirSync(dataDir,{recursive:true});mkdirSync(uploads,{recursive:true});
  if(fresh&&!existsSync(seed))throw Error('The reference seed SQL is missing.');
  // Persist the fresh key before creating the database, so interrupted setup can resume.
  if(!existsSync(envFile)&&key){const databaseUrl='file:'+dbFile.replaceAll('\\','/');writeFileSync(envFile,[`APP_SECRET_KEY=${key}`,`NEXTAUTH_SECRET=${randomBytes(32).toString('hex')}`,`DATABASE_URL=${JSON.stringify(databaseUrl)}`,`UPLOAD_DIR=${JSON.stringify(uploads.replaceAll('\\','/'))}`,`CLIENT_DATA_DIR=${JSON.stringify(dataDir.replaceAll('\\','/'))}`,`NEXTAUTH_URL=${origin}`,`SITE_URL=${origin}`,''].join('\n'),{flag:'wx',mode:0o600});}
  const db=new DatabaseSync(dbFile);
  try{
    if(fresh)db.exec(readFileSync(seed,'utf8'));
    const row=db.prepare("SELECT value FROM Setting WHERE key='admin'").get(),admin=row?JSON.parse(row.value):{};
    if(!admin.passwordHash){if(!key)throw Error('Restore the original application key before initializing the owner.');const ownerPassword=firstPassword||await password();if(ownerPassword.length<12||/[\r\n\0]/.test(ownerPassword))throw Error('Choose an owner password of at least 12 characters without line breaks.');const salt=randomBytes(16).toString('hex');
      const value=JSON.stringify({passwordHash:'scrypt:'+salt+':'+scryptSync(ownerPassword,salt,64).toString('hex'),secret:encrypt(randomBytes(32).toString('hex'),key),sessionVersion:1});db.prepare("INSERT INTO Setting(key,value,updatedAt) VALUES('admin',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updatedAt=CURRENT_TIMESTAMP").run(value);
    }
  }finally{db.close();}
  if(php&&!existsSync(configFile)){if(!key)throw Error('Application key is required.');const config={app_secret_key:key,site_url:origin,db_path:dbFile.replaceAll('\\','/'),upload_dir:uploads.replaceAll('\\','/'),publish:[],cron_token:'',dev:url.protocol==='http:'};const portable=dataDir===join(root,'almachaab-app','data')&&uploads===join(dataDir,'uploads');writeFileSync(configFile,`<?php\n$config = json_decode(base64_decode('${Buffer.from(JSON.stringify(config)).toString('base64')}'), true, 512, JSON_THROW_ON_ERROR);\n${portable?"$config['db_path'] = __DIR__.'/data/custom.db';\n$config['upload_dir'] = __DIR__.'/data/uploads';\n":''}return $config;\n`,{flag:'wx',mode:0o600});}
  copySeedImages(join(root,'seed-uploads'),uploads);
  console.log(JSON.stringify({status:'SETUP_COMPLETE',mode:php?'php':'node',createdDatabase:fresh,existingDataPreserved:!fresh,origin,credentials:'Private configuration retained locally; passwords and keys are not printed.',next:php?'Keep almachaab-app outside public_html. Run php almachaab-app/cron.php check on the host.':'Install dependencies, run npm run build, then npm start.'},null,2));
}catch(error){console.error(error instanceof Error?error.message:'Setup failed.');process.exitCode=1;}
