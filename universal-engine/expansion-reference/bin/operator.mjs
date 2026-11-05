#!/usr/bin/env node
import {readFileSync,existsSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {ModuleWorkspace} from '../src/module-workspace.mjs';
import {AccessController} from '../src/secure-runtime.mjs';
import {ErasureLedger} from '../src/erasure-ledger.mjs';
import {PrivacyService} from '../src/privacy-service.mjs';
import {loadCodec,createKeyfile,createBackupKey,loadBackupKey,writePrivateJson} from '../src/operator-config.mjs';
import {backupWorkspace,restoreWorkspace} from '../src/backup.mjs';
import {rotateStorageCodec,validateProtectedStorage} from '../src/storage-maintenance.mjs';
process.umask(0o077);
const [command,...args]=process.argv.slice(2),options={};
try{
 for(let i=0;i<args.length;i+=2){if(!/^--[a-z-]+$/.test(args[i])||!args[i+1]||Object.hasOwn(options,args[i].slice(2)))throw new Error('invalid operator arguments');options[args[i].slice(2)]=args[i+1];}
 const take=(name)=>{const value=options[name];if(!value)throw new Error(`missing --${name}`);return value;};
 const absolute=name=>{const p=take(name);if(!isAbsolute(p))throw new Error(`--${name} must be absolute`);return p;};
 const allowed={keys:['out'],'backup-key':['out'],init:['db','keys','tenant','site','actor','name'],'issue-token':['db','keys','tenant','site','actor','grants','expires-hours','out'],'select-module':['db','keys','tenant','site','actor','module','enabled','expected-revision','command-key'],'revoke-token':['db','keys','token-id'],inspect:['db','keys'],journal:['db','keys','out'],backup:['db','keys','backup-key','backup-key-id','out'],restore:['source','out','keys','backup-key','journal','minimum-sequence'],convert:['db','keys'],rotate:['db','keys','next-keys']};
 allowed['ledger-init']=['db','keys','ledger'];for(const name of ['inspect','journal','backup','rotate'])allowed[name].push('ledger');
 if(!Object.hasOwn(allowed,command)||Object.keys(options).some(k=>!allowed[command].includes(k)))throw new Error('invalid operator command or option');
 let result;
 if(command==='keys')result=createKeyfile(absolute('out'));
 else if(command==='backup-key')result=createBackupKey(absolute('out'));
 else if(command==='restore')result=restoreWorkspace({source:absolute('source'),destination:absolute('out'),codec:loadCodec(absolute('keys')),backupKey:loadBackupKey(absolute('backup-key')),erasureJournal:JSON.parse(readFileSync(absolute('journal'),'utf8')),minimumErasureSequence:Number(take('minimum-sequence'))});
 else{
  const path=absolute('db');if(command!=='init'&&!existsSync(path))throw new Error('database does not exist');if(command==='init'&&existsSync(path))throw new Error('init requires a new database path');
  const w=new ModuleWorkspace(path,{...(command==='convert'?{}:{codec:loadCodec(absolute('keys'))})});let ledger=null;try{if(options.ledger)ledger=new ErasureLedger(w,absolute('ledger'));const registered=!!w.db.prepare('SELECT journal_id FROM mw_privacy_journal_state WHERE id=1').get().journal_id;if(registered&&!ledger&&['journal','backup','rotate'].includes(command))throw new Error('registered erasure ledger must be supplied');if(ledger)new PrivacyService(w,{ledger}).recoverPendingErasures();
   if(command==='ledger-init')result={journalId:ledger.journalId,sequence:ledger.head().sequence,path:ledger.path};
   if(command==='init')result=w.createInstallation({tenant:take('tenant'),installationId:take('site'),actor:take('actor'),commandKey:'operator-bootstrap',name:take('name')});
   if(command==='issue-token'){const hours=Number(take('expires-hours'));if(!Number.isSafeInteger(hours)||hours<1||hours>2160)throw new Error('expires-hours must be 1 to 2160');const credentials=new AccessController(w).issueToken({tenant:take('tenant'),installationId:take('site'),actor:take('actor'),grants:JSON.parse(readFileSync(absolute('grants'),'utf8')),expiresAtMs:w.now()+hours*3600000});writePrivateJson(absolute('out'),credentials);result={tokenId:credentials.tokenId,credentialFile:options.out,expiresAtMs:credentials.expiresAtMs};}
   if(command==='select-module'){if(!['true','false'].includes(take('enabled')))throw new Error('enabled must be true or false');result=w.configureModule({tenant:take('tenant'),installationId:take('site'),actor:take('actor'),commandKey:take('command-key'),moduleId:take('module'),enabled:take('enabled')==='true',expectedRevision:Number(take('expected-revision'))});}
   if(command==='revoke-token')result=new AccessController(w).revokeToken(take('token-id'));
   if(command==='inspect')result={...validateProtectedStorage(w),schemaVersion:w.db.prepare('SELECT version FROM mw_schema').get().version,ledger:ledger?{journalId:ledger.journalId,sequence:ledger.head().sequence,validatedEntries:ledger.entries().length}:null,integrity:w.db.prepare('PRAGMA integrity_check').get().integrity_check,foreignKeyErrors:w.db.prepare('PRAGMA foreign_key_check').all().length};
   if(command==='journal')result={journalFile:writePrivateJson(absolute('out'),new PrivacyService(w,{ledger}).exportErasureJournal())};
   if(command==='backup')result=backupWorkspace({workspace:w,destination:absolute('out'),backupKey:loadBackupKey(absolute('backup-key')),keyId:take('backup-key-id')});
   if(command==='convert')result=rotateStorageCodec(w,loadCodec(absolute('keys')));
   if(command==='rotate'){const next=loadCodec(absolute('next-keys'));if(ledger){next.decode(w.db.prepare('SELECT key_check FROM mw_storage').get().key_check,['mw_storage','1']);w.codec.decode(next.encode({probe:true},['rotation','probe']),['rotation','probe']);ledger.rotateCodec(next);}result=rotateStorageCodec(w,next);}
  }finally{ledger?.close();w.close();}
 }
 process.stdout.write(JSON.stringify(result)+'\n');
}catch(e){process.stderr.write(`Operator command failed: ${e.message}\n`);process.exitCode=1;}
