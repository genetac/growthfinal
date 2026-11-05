// Shared helpers of the php-staff-signin pair: a random test owner password set with the kit's own cron command, and sign-in.
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
export function setOwnerPassword(dir){const password=randomBytes(15).toString('base64url');execFileSync('php',['cron.php','owner-password'],{cwd:join(dir,'almachaab-app'),env:{...process.env,ALMA_OWNER_PASSWORD:password},encoding:'utf8'});return password;}
export async function signIn(origin,body){const r=await fetch(origin+'/api/admin/login',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});return {status:r.status,cookie:(r.headers.get('set-cookie')||'').split(';')[0],body:await r.json().catch(()=>({}))};}
