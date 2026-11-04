// Builds a real PHP client kit from the pinned Getspace kit with the given modules, extracts it to a scratch folder,
// creates a local config and database, and serves it with `php -S` exactly as local-test/start-mac-linux.sh does.
// Returns fetch helpers with an owner session cookie minted by the kit's own Auth class. Nothing touches client data.
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildClientProject} from '../../lib/client-project-builder.ts';
import {readClientZip} from '../../lib/client-project-zip.ts';

const root=fileURLToPath(new URL('../../',import.meta.url));
/** env: extra environment for the PHP server process (provider secrets for webhook tests). */
export async function servePhpClient(t,modules,env={}){
 const port=18000+Math.floor(Math.random()*20000),origin=`http://localhost:${port}`;
 const zip=readFileSync(join(root,'public/client-kits/Alma-Chaab-Getspace-v1.12.0-rc.15-growth1.zip'));
 const profile={schemaVersion:1,clientId:'fixture',displayName:'Sample Studio',runtime:'php',vertical:'general',origin,designId:'calm-local',market:{city:'Kaunas',country:'LT',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules};
 const built=buildClientProject(new Uint8Array(zip),{profile,identity:{phone:'',address:''},evidenceHash:'fixture',pageBriefs:[]});
 const dir=mkdtempSync(join(tmpdir(),'growth-php-client-'));let server;
 // Stop the server before removing its folder (Windows keeps open files locked).
 t.after(async()=>{if(server&&server.exitCode===null){const gone=new Promise(r=>server.once('exit',r));server.kill();await gone;}try{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch{}});
 for(const [path,bytes] of readClientZip(built.bytes)){const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,bytes);}
 const app=join(dir,'almachaab-app');
 execFileSync('php',['make-config.php',app,String(port)],{cwd:join(dir,'local-test')});
 writeFileSync(join(dir,'mint.php'),`<?php define('ALMA_APP_DIR', __DIR__.'/almachaab-app');spl_autoload_register(function($c){if(!str_starts_with($c,'Alma\\\\'))return;$f=ALMA_APP_DIR.'/src/'.str_replace('\\\\','/',substr($c,5)).'.php';if(is_file($f))require $f;});
\\Alma\\Config::load(require ALMA_APP_DIR.'/config.php');$p=\\Alma\\Config::get('db_path');if(!is_file($p)){@mkdir(dirname($p),0700,true);(new PDO('sqlite:'.$p))->exec((string)file_get_contents(ALMA_APP_DIR.'/data/seed.sql'));}echo \\Alma\\Auth::ownerToken();`);
 const token=execFileSync('php',['mint.php'],{cwd:dir,encoding:'utf8'}).trim();
 server=spawn('php',['-S',`localhost:${port}`,'-t','../public_html','router.php'],{cwd:join(dir,'local-test'),stdio:'ignore',env:{...process.env,...env}});
 for(let i=0;i<100;i++){try{await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)});break;}catch{await new Promise(r=>setTimeout(r,100));}}
 const call=async(path,{method='GET',body,owner=true,headers={}}={})=>{
  const r=await fetch(origin+path,{signal:AbortSignal.timeout(15000),method,headers:{...(owner?{cookie:'alma_admin='+token}:{}),...(body!==undefined?{'content-type':'application/json',origin}:{}),...headers},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
  const text=await r.text();let json;try{json=JSON.parse(text);}catch{json={raw:text.slice(0,300)};}
  return {status:r.status,body:json,headers:r.headers};
 };
 return {dir,origin,built,call};
}
