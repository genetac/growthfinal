/** Descriptor and local simulation only; no transport, credentials or live provider SDK. */
import {readFileSync} from 'node:fs';
const allowed=new Set(JSON.parse(readFileSync(new URL('../data/frameworks.json',import.meta.url),'utf8')).externalOptions.map(x=>x.id));
export function reviewAdapter({id,mode,operations,accountRef}){
 if(!allowed.has(id)||!['read','write'].includes(mode)||!Array.isArray(operations)||!operations.length||operations.some(x=>typeof x!=='string'||!/^[a-z][a-z0-9.-]{0,63}$/.test(x)))throw new Error('invalid adapter descriptor');
 if(typeof accountRef!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(accountRef))throw new Error('account reference required; credentials are not accepted');
 return {id,mode,operations:[...new Set(operations)],accountRef,providerInstalled:false,providerVerified:false,externalWritesEnabled:false,activationReady:false};
}
export function simulateProviderOutcome(scenario){
 if(scenario==='accepted')return {state:'confirmed',simulated:true};
 if(scenario==='rejected-before-send')return {state:'failed',simulated:true};
 if(scenario==='timeout-after-possible-acceptance')return {state:'uncertain',retry:'reconcile-before-retry',simulated:true};
 throw new Error('unknown simulation scenario');
}
