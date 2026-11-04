// Case-by-case comparison of PHP kernel helpers with their Node twins (see php-kernel-eval.php).
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ModuleError} from '../../client-runtime-adapters/kernel/node/kernel.ts';

const harness=fileURLToPath(new URL('./php-kernel-eval.php',import.meta.url));
/** calls: [["Class::method",[args]],...] → [{value}|{error:code}|{crash}] */
export function php(calls){const r=spawnSync('php',[harness],{input:JSON.stringify({calls}),encoding:'utf8'});if(r.status!==0)throw Error(r.stderr+r.stdout);return JSON.parse(r.stdout);}
export const node=fn=>{try{return {value:fn()};}catch(e){if(e instanceof ModuleError)return {error:e.code};return {crash:String(e)};}};
